
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders as supabaseCorsHeaders } from "npm:@supabase/supabase-js@^2/cors";
import { ApiClient, BibleClient } from "npm:@youversion/platform-core";
import "npm:jsdom@26";

type Json = Record<string, any>;

class ApplicationError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "ApplicationError";
    this.status = status;
  }
}

function readErrorField(error: unknown, field: string): string | null {
  if (!error || typeof error !== "object") return null;
  const value = (error as Record<string, unknown>)[field];
  return typeof value === "string" && value.trim() ? value : null;
}

function statusForDatabaseError(code: string | null): number {
  switch (code) {
    case "42501": return 403; // insufficient_privilege / RLS / GRANT
    case "23505": return 409; // unique_violation
    case "23503": return 409; // foreign_key_violation
    case "23502":
    case "22P02":
    case "22001":
    case "22007":
    case "22008": return 400;
    case "PGRST116": return 404;
    default: return 500;
  }
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PODCAST_RSS_URL = "https://anchor.fm/s/3410005c/podcast/rss";
const MAX_TEXT = 50000;

/* =========================================================
   CORS E ORIGENS AUTORIZADAS
========================================================= */

function normalizeOrigin(value: string): string | null {
  const raw = value.trim().replace(/\/+$/, "");
  if (!raw) return null;

  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw)
    ? raw
    : (raw.startsWith("localhost:") || raw.startsWith("127.0.0.1:")
      ? `http://${raw}`
      : `https://${raw}`);

  try {
    const parsed = new URL(candidate);

    if (
      parsed.protocol !== "https:" &&
      parsed.protocol !== "http:"
    ) {
      return null;
    }

    return parsed.origin;
  } catch {
    return null;
  }
}

const DEFAULT_ALLOWED_ORIGINS = [
  "https://www.meuviveremdeus.com.br",
  "https://meuviveremdeus.com.br",
  "https://site-biblico.padilhamarcosvmh.workers.dev",
];

function allowedOriginsFromEnvironment(): Set<string> {
  const configured = (
    Deno.env.get("ALLOWED_ORIGINS") || ""
  )
    .split(/[,;\s]+/)
    .map(normalizeOrigin)
    .filter((value): value is string => Boolean(value));

  const result = new Set<string>(DEFAULT_ALLOWED_ORIGINS);

  for (const value of configured) {
    result.add(value);
  }

  return result;
}

function cors(req: Request): Headers {
  const origin = req.headers.get("Origin");
  const requestOrigin = origin ? normalizeOrigin(origin) : null;
  const allowed = allowedOriginsFromEnvironment();

  /*
   * Utiliza os cabeçalhos oficiais do Supabase JS.
   * Isso mantém a lista de cabeçalhos compatível com o SDK,
   * inclusive apikey, x-client-info e cabeçalhos adicionais.
   */
  const headers = new Headers(supabaseCorsHeaders);

  // Não utiliza wildcard: a origem precisa estar autorizada.
  headers.delete("Access-Control-Allow-Origin");

  headers.set(
    "Access-Control-Allow-Methods",
    "POST, OPTIONS",
  );

  headers.set("Access-Control-Max-Age", "86400");
  headers.set("Vary", "Origin");

  if (requestOrigin && allowed.has(requestOrigin)) {
    headers.set(
      "Access-Control-Allow-Origin",
      requestOrigin,
    );
  }

  return headers;
}

/* =========================================================
   CONFIGURAÇÃO SUPABASE
========================================================= */

function getSupabasePublishableKey(): string | null {
  const direct =
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ||
    Deno.env.get("SUPABASE_ANON_KEY");

  if (direct) {
    return direct;
  }

  const serialized = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");

  if (!serialized) {
    return null;
  }

  try {
    const parsed = JSON.parse(serialized);

    const defaultKey =
      parsed && typeof parsed === "object"
        ? parsed.default
        : null;

    return typeof defaultKey === "string" && defaultKey.length > 0
      ? defaultKey
      : null;
  } catch (error) {
    console.error(
      "SUPABASE_PUBLISHABLE_KEYS não contém JSON válido.",
      error,
    );

    return null;
  }
}

/* =========================================================
   UTILITÁRIOS
========================================================= */

function reply(
  data: unknown,
  status = 200,
  headers: HeadersInit = {},
): Response {
  return Response.json(data, {
    status,
    headers,
  });
}

function validId(v: unknown): v is string {
  return typeof v === "string" && UUID.test(v);
}

function text(v: unknown, max = MAX_TEXT): string | null {
  if (v == null) return null;

  if (typeof v !== "string" || v.length > max) {
    throw new ApplicationError("Campo de texto inválido.", 400);
  }

  return v.trim() || null;
}

function int(v: unknown, fallback = 0): number {
  const n = Number(v);

  return Number.isInteger(n) ? n : fallback;
}

/* =========================================================
   UTILITÁRIOS XML E PODCAST
========================================================= */

function xmlDecode(v: string): string {
  return v
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) =>
      String.fromCodePoint(Number(n))
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
      String.fromCodePoint(parseInt(n, 16))
    )
    .trim();
}

function xmlTag(xml: string, tag: string): string | null {
  const t = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const m = xml.match(
    new RegExp(
      `<${t}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${t}>`,
      "i",
    ),
  );

  return m ? xmlDecode(m[1]) : null;
}

function xmlAttr(
  xml: string,
  tag: string,
  attr: string,
): string | null {
  const t = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const a = attr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const m = xml.match(
    new RegExp(
      `<${t}\\b[^>]*\\b${a}=["']([^"']+)["']`,
      "i",
    ),
  );

  return m ? xmlDecode(m[1]) : null;
}

function cleanHtmlText(v: string | null): string {
  return (v || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1200);
}


/* =========================================================
   REFERÊNCIAS CRUZADAS BÍBLICAS — NOVO SCHEMA
========================================================= */

function parseBibleSource(body: Json): {
  bookCode: string;
  chapter: number;
  verse: number;
} | null {
  const raw = text(body.source_reference, 250);

  // Compatibilidade com o formato antigo: GEN.1.1
  if (raw) {
    const match = raw.match(
      /^([A-Z0-9]{3})\.(\d+)\.(\d+)$/i
    );

    if (!match) return null;

    const chapter = Number(match[2]);
    const verse = Number(match[3]);

    if (
      !Number.isInteger(chapter) ||
      chapter < 1 ||
      !Number.isInteger(verse) ||
      verse < 1
    ) {
      return null;
    }

    return {
      bookCode: match[1].toUpperCase(),
      chapter,
      verse,
    };
  }

  // Compatibilidade com chamadas que enviam book/chapter/verse.
  const bookCode =
    typeof body.book === "string"
      ? body.book.trim().toUpperCase()
      : "";

  const chapter = Number(body.chapter);
  const verse = Number(body.verse);

  if (
    !/^[A-Z0-9]{3}$/.test(bookCode) ||
    !Number.isInteger(chapter) ||
    chapter < 1 ||
    !Number.isInteger(verse) ||
    verse < 1
  ) {
    return null;
  }

  return {
    bookCode,
    chapter,
    verse,
  };
}

function flattenBibleCrossReferences(rows: Json[]): Json[] {
  type ExtractedReference = {
    target_reference: string;
    explanation?: string | null;
    source_name?: string | null;
    legacy_id?: string | number | null;
  };

  function extract(value: unknown, inherited: Partial<ExtractedReference> = {}): ExtractedReference[] {
    if (typeof value === "string") {
      return value
        .split(/[|;\n]+/)
        .map((part) => part.trim())
        .filter(Boolean)
        .map((target_reference) => ({
          target_reference,
          explanation: inherited.explanation ?? null,
          source_name: inherited.source_name ?? null,
          legacy_id: inherited.legacy_id ?? null,
        }));
    }

    if (Array.isArray(value)) {
      return value.flatMap((item) => extract(item, inherited));
    }

    if (!value || typeof value !== "object") {
      // Valores numéricos isolados não podem ser convertidos em referências
      // legíveis sem uma tabela auxiliar que mapeie IDs de versículos.
      return [];
    }

    const entry = value as Json;
    const metadata: Partial<ExtractedReference> = {
      explanation:
        typeof entry.explanation === "string"
          ? entry.explanation
          : typeof entry.note === "string"
            ? entry.note
            : typeof entry.description === "string"
              ? entry.description
              : inherited.explanation ?? null,
      source_name:
        typeof entry.source_name === "string"
          ? entry.source_name
          : inherited.source_name ?? null,
      legacy_id: entry.legacy_id ?? entry.id ?? inherited.legacy_id ?? null,
    };

    const directReference =
      entry.reference ??
      entry.target_reference ??
      entry.bible_reference ??
      entry.ref ??
      entry.passage ??
      entry.target;

    if (typeof directReference === "string") {
      return extract(directReference, metadata);
    }

    // Compatibilidade com objetos que já tragam livro/capítulo/versículo.
    const targetBook =
      entry.target_book_code ??
      entry.book_code ??
      entry.target_book ??
      entry.book;
    const targetChapter = entry.target_chapter ?? entry.chapter;
    const targetVerse = entry.target_verse ?? entry.verse;

    if (
      typeof targetBook === "string" &&
      Number.isInteger(Number(targetChapter)) &&
      Number.isInteger(Number(targetVerse))
    ) {
      return extract(
        `${targetBook} ${Number(targetChapter)}:${Number(targetVerse)}`,
        metadata,
      );
    }

    // Alguns formatos agrupam as passagens dentro de refs/references.
    for (const key of [
      "references",
      "refs",
      "reference_list",
      "targets",
      "items",
      "verses",
    ]) {
      if (entry[key] !== undefined) {
        return extract(entry[key], metadata);
      }
    }

    return [];
  }

  return rows.flatMap((row: Json) => {
    const sourceReference =
      `${row.source_book_code}.` +
      `${row.source_chapter}.` +
      `${row.source_verse}`;

    const references = extract(row.reference_list, {
      source_name: row.source_name ?? null,
    });

    return references.map((entry, index) => ({
      id: entry.legacy_id ?? `${row.id}:${index}`,
      row_id: row.id,
      source_reference: sourceReference,
      target_reference: entry.target_reference,
      explanation: entry.explanation ?? null,
      source_name: entry.source_name ?? row.source_name ?? null,
      created_at: row.created_at,
      anchor_text: row.anchor_text,
      anchor_language: row.anchor_language,
      anchor_translation: row.anchor_translation,
      source_url: row.source_url,
      source_license: row.source_license,
      dataset_version: row.dataset_version,
      anchor_sort: row.anchor_sort,
    }));
  });
}


/* =========================================================
   AUTENTICAÇÃO E PROCESSAMENTO PRINCIPAL
========================================================= */

Deno.serve(async (req: Request) => {
  const headers = cors(req);

  const fail = (
    message: string,
    status = 400,
  ): Response => {
    return reply(
      {
        success: false,
        error: message,
      },
      status,
      headers,
    );
  };

  let actionForError = "unparsed-request";

  const requestOrigin = req.headers.get("Origin");

  const allowedOrigin = headers.get(
    "Access-Control-Allow-Origin",
  );

  /*
   * A requisição OPTIONS deve ser respondida antes de
   * qualquer validação de autenticação.
   */
  if (req.method === "OPTIONS") {
    if (requestOrigin && !allowedOrigin) {
      console.warn(
        "Origem recusada pelo CORS:",
        normalizeOrigin(requestOrigin) || "inválida",
      );

      return reply(
        {
          success: false,
          error: "Origem não autorizada pelo CORS.",
        },
        403,
        headers,
      );
    }

    return new Response(null, {
      status: 204,
      headers,
    });
  }

  if (requestOrigin && !allowedOrigin) {
    console.warn(
      "Origem recusada pelo CORS:",
      normalizeOrigin(requestOrigin) || "inválida",
    );

    return reply(
      {
        success: false,
        error: `Origem não autorizada pelo CORS: ${
          normalizeOrigin(requestOrigin) || "inválida"
        }. Adicione-a ao secret ALLOWED_ORIGINS.`,
      },
      403,
      headers,
    );
  }

  if (req.method !== "POST") {
    return reply(
      {
        error: "Método não permitido.",
      },
      405,
      headers,
    );
  }

  try {
    let body: Json;

    try {
      body = await req.json();
    } catch {
      return fail("JSON inválido.", 400);
    }

    const action = body?.action;

    if (typeof action !== "string" || !action) {
      return fail("Ação inválida.");
    }

    actionForError = action;

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const publicKey = getSupabasePublishableKey();

    if (!supabaseUrl || !publicKey) {
      console.error("Supabase runtime env missing", {
        hasUrl: Boolean(supabaseUrl),
        hasPublishableKey: Boolean(publicKey),
        hasPublishableKeysJson: Boolean(
          Deno.env.get("SUPABASE_PUBLISHABLE_KEYS"),
        ),
        hasLegacyAnonKey: Boolean(
          Deno.env.get("SUPABASE_ANON_KEY"),
        ),
      });

      return reply(
        {
          error:
            "Configuração do Supabase incompleta no servidor. A função não recebeu SUPABASE_URL e/ou uma chave publicável do runtime.",
        },
        500,
        headers,
      );
    }

    const authorization =
      req.headers.get("Authorization") || "";

    const accessToken = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    if (!accessToken) {
      return reply(
        {
          error: "Autenticação necessária.",
        },
        401,
        headers,
      );
    }

    /*
     * Todas as consultas utilizam o JWT do usuário.
     * O banco continua aplicando as políticas RLS.
     */
    const db = createClient(supabaseUrl, publicKey, {
      global: {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    const { data: auth, error: authError } =
      await db.auth.getUser(accessToken);

    if (authError || !auth.user) {
      return reply(
        {
          error: "Sessão inválida ou expirada.",
        },
        401,
        headers,
      );
    }

    const userId = auth.user.id;

    async function owns(
      table: string,
      id: string,
      select = "id",
    ): Promise<boolean> {
      const { data, error } = await db
        .from(table)
        .select(select)
        .eq("id", id)
        .eq("user_id", userId)
        .maybeSingle();

      if (error) throw error;

      return Boolean(data);
    }

    async function ownedNotebook(id: string): Promise<boolean> {
      return owns("study_notebooks", id);
    }

    async function ownedTopic(id: string): Promise<boolean> {
      return owns("notebook_topics", id);
    }

    async function ownedNote(id: string): Promise<boolean> {
      return owns("study_notes", id);
    }

    async function checkStudyRelations(
      input: Json,
    ): Promise<void> {
      if (input.notebook_id != null) {
        if (
          !validId(input.notebook_id) ||
          !(await ownedNotebook(input.notebook_id))
        ) {
          throw new ApplicationError(
            "Caderno inválido ou não pertence a esta conta.",
            400,
          );
        }
      }

      if (input.topic_id != null) {
        if (
          !validId(input.topic_id) ||
          !(await ownedTopic(input.topic_id))
        ) {
          throw new ApplicationError(
            "Tema inválido ou não pertence a esta conta.",
            400,
          );
        }

        const { data: topic, error } = await db
          .from("notebook_topics")
          .select("notebook_id")
          .eq("id", input.topic_id)
          .eq("user_id", userId)
          .single();

        if (error) throw error;

        if (
          input.notebook_id &&
          topic.notebook_id &&
          topic.notebook_id !== input.notebook_id
        ) {
          throw new ApplicationError(
            "O tema selecionado pertence a outro caderno.",
            400,
          );
        }
      }

      if (input.subtopic_id != null) {
        if (!input.topic_id) {
          throw new ApplicationError(
            "Selecione o tema ao qual o subtópico pertence.",
            400,
          );
        }

        if (!validId(input.subtopic_id)) {
          throw new ApplicationError("Subtópico inválido.", 400);
        }

        const { data: sub, error } = await db
          .from("notebook_subtopics")
          .select("topic_id")
          .eq("id", input.subtopic_id)
          .eq("user_id", userId)
          .maybeSingle();

        if (error) throw error;

        if (!sub) {
          throw new ApplicationError(
            "Subtópico inválido ou não pertence a esta conta.",
            400,
          );
        }

        if (sub.topic_id !== input.topic_id) {
          throw new ApplicationError(
            "O subtópico não pertence ao tema selecionado.",
            400,
          );
        }
      }
    }

    /* =====================================================
       PERFIL E PREFERÊNCIAS
    ===================================================== */

    if (action === "profile-get") {
      const { data, error } = await db
        .from("profiles")
        .select(
          "id,username,display_name,created_at,updated_at",
        )
        .eq("id", userId)
        .maybeSingle();

      if (error) throw error;

      return reply(
        {
          success: true,
          profile: data,
        },
        200,
        headers,
      );
    }

    if (action === "profile-update") {
      const username = text(body.username, 24)?.toLowerCase();
      const display_name = text(body.display_name, 80);

      if (
        !username ||
        !/^[a-z0-9_]{3,24}$/.test(username) ||
        !display_name
      ) {
        return fail(
          "Nome de usuário ou nome de exibição inválido.",
          400,
        );
      }

      const { data, error } = await db
        .from("profiles")
        .upsert({
          id: userId,
          username,
          display_name,
          updated_at: new Date().toISOString(),
        })
        .select()
        .single();

      if (error) throw error;

      return reply(
        {
          success: true,
          profile: data,
        },
        200,
        headers,
      );
    }

    if (action === "preferences-get") {
      const { data, error } = await db
        .from("user_preferences")
        .select("preferences,updated_at")
        .eq("user_id", userId)
        .maybeSingle();

      if (error) throw error;

      return reply(
        {
          success: true,
          preferences: data?.preferences || {},
        },
        200,
        headers,
      );
    }

    if (action === "preferences-update") {
      if (
        !body.preferences ||
        typeof body.preferences !== "object" ||
        Array.isArray(body.preferences)
      ) {
        return fail("Preferências inválidas.");
      }

      const { data, error } = await db
        .from("user_preferences")
        .upsert({
          user_id: userId,
          preferences: body.preferences,
          updated_at: new Date().toISOString(),
        })
        .select()
        .single();

      if (error) throw error;

      return reply(
        {
          success: true,
          preferences: data.preferences,
        },
        200,
        headers,
      );
    }

    /* =====================================================
       CADERNOS
    ===================================================== */

    if (action === "study-list-notebooks") {
      const { data, error } = await db
        .from("study_notebooks")
        .select("*")
        .eq("user_id", userId)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true });

      if (error) throw error;

      return reply(
        {
          success: true,
          notebooks: data || [],
        },
        200,
        headers,
      );
    }

    if (action === "study-create-notebook") {
      const title = text(body.title, 180);

      if (!title) {
        return fail("Informe o título do caderno.");
      }

      const { data, error } = await db
        .from("study_notebooks")
        .insert({
          user_id: userId,
          title,
          description: text(body.description, 2000),
          sort_order: int(body.sort_order),
        })
        .select()
        .single();

      if (error) throw error;

      return reply(
        {
          success: true,
          notebook: data,
        },
        200,
        headers,
      );
    }

    if (action === "study-update-notebook") {
      if (!validId(body.id)) {
        return fail("Identificador do caderno inválido.");
      }

      const patch: Json = {
        updated_at: new Date().toISOString(),
      };

      if (body.title !== undefined) {
        patch.title = text(body.title, 180);

        if (!patch.title) {
          return fail("Informe o título do caderno.");
        }
      }

      if (body.description !== undefined) {
        patch.description = text(body.description, 2000);
      }

      if (body.sort_order !== undefined) {
        patch.sort_order = int(body.sort_order);
      }

      const { data, error } = await db
        .from("study_notebooks")
        .update(patch)
        .eq("id", body.id)
        .eq("user_id", userId)
        .select()
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return fail("Caderno não encontrado.", 404);
      }

      return reply(
        {
          success: true,
          notebook: data,
        },
        200,
        headers,
      );
    }

    if (action === "study-delete-notebook") {
      if (!validId(body.id)) {
        return fail("Identificador do caderno inválido.");
      }

      const { data, error } = await db
        .from("study_notebooks")
        .delete()
        .eq("id", body.id)
        .eq("user_id", userId)
        .select("id")
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return fail("Caderno não encontrado.", 404);
      }

      return reply({ success: true }, 200, headers);
    }

    if (action === "study-reorder-notebooks") {
      if (
        !Array.isArray(body.items) ||
        body.items.length > 200
      ) {
        return fail("Lista de ordenação inválida.");
      }

      for (const item of body.items) {
        if (
          !validId(item?.id) ||
          !(await ownedNotebook(item.id))
        ) {
          return fail("A lista contém um caderno inválido.");
        }
      }

      for (const item of body.items) {
        const { error } = await db
          .from("study_notebooks")
          .update({
            sort_order: int(item.sort_order),
            updated_at: new Date().toISOString(),
          })
          .eq("id", item.id)
          .eq("user_id", userId);

        if (error) throw error;
      }

      return reply({ success: true }, 200, headers);
    }

    /* =====================================================
       TEMAS E SUBTÓPICOS
    ===================================================== */

    if (action === "list-topics") {
      let query = db
        .from("notebook_topics")
        .select("*")
        .eq("user_id", userId)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true });

      if (body.notebook_id) {
        if (
          !validId(body.notebook_id) ||
          !(await ownedNotebook(body.notebook_id))
        ) {
          return fail("Caderno inválido.");
        }

        query = query.eq("notebook_id", body.notebook_id);
      }

      const { data, error } = await query;

      if (error) throw error;

      return reply(
        {
          success: true,
          topics: data || [],
        },
        200,
        headers,
      );
    }

    if (action === "create-topic") {
      const title = text(body.title, 180);

      if (!title) {
        return fail("Informe o título do tema.");
      }

      const notebookId = body.notebook_id || null;

      if (
        notebookId &&
        (
          !validId(notebookId) ||
          !(await ownedNotebook(notebookId))
        )
      ) {
        return fail(
          "Caderno inválido ou não pertence a esta conta.",
        );
      }

      const { data, error } = await db
        .from("notebook_topics")
        .insert({
          user_id: userId,
          notebook_id: notebookId,
          title,
          description: text(body.description, 2000),
          sort_order: int(body.sort_order),
        })
        .select()
        .single();

      if (error) throw error;

      return reply(
        {
          success: true,
          topic: data,
        },
        200,
        headers,
      );
    }

    if (
      action === "rename-topic" ||
      action === "update-topic"
    ) {
      if (!validId(body.id)) {
        return fail("Identificador do tema inválido.");
      }

      const patch: Json = {
        updated_at: new Date().toISOString(),
      };

      if (body.title !== undefined) {
        patch.title = text(body.title, 180);

        if (!patch.title) {
          return fail("Informe o título do tema.");
        }
      }

      if (body.description !== undefined) {
        patch.description = text(body.description, 2000);
      }

      if (body.sort_order !== undefined) {
        patch.sort_order = int(body.sort_order);
      }

      if (body.notebook_id !== undefined) {
        patch.notebook_id = body.notebook_id || null;

        if (
          patch.notebook_id &&
          (
            !validId(patch.notebook_id) ||
            !(await ownedNotebook(patch.notebook_id))
          )
        ) {
          return fail("Caderno inválido.");
        }
      }

      const { data, error } = await db
        .from("notebook_topics")
        .update(patch)
        .eq("id", body.id)
        .eq("user_id", userId)
        .select()
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return fail("Tema não encontrado.", 404);
      }

      return reply(
        {
          success: true,
          topic: data,
        },
        200,
        headers,
      );
    }

    if (action === "delete-topic") {
      if (!validId(body.id)) {
        return fail("Identificador do tema inválido.");
      }

      const { data, error } = await db
        .from("notebook_topics")
        .delete()
        .eq("id", body.id)
        .eq("user_id", userId)
        .select("id")
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return fail("Tema não encontrado.", 404);
      }

      return reply({ success: true }, 200, headers);
    }

    if (action === "reorder-topics") {
      if (
        !Array.isArray(body.items) ||
        body.items.length > 300
      ) {
        return fail("Lista de ordenação inválida.");
      }

      for (const item of body.items) {
        if (
          !validId(item?.id) ||
          !(await ownedTopic(item.id))
        ) {
          return fail("A lista contém um tema inválido.");
        }
      }

      for (const item of body.items) {
        const { error } = await db
          .from("notebook_topics")
          .update({
            sort_order: int(item.sort_order),
            updated_at: new Date().toISOString(),
          })
          .eq("id", item.id)
          .eq("user_id", userId);

        if (error) throw error;
      }

      return reply({ success: true }, 200, headers);
    }

    if (action === "list-subtopics") {
      if (
        !validId(body.topic_id) ||
        !(await ownedTopic(body.topic_id))
      ) {
        return fail(
          "Tema inválido ou não pertence a esta conta.",
        );
      }

      const { data, error } = await db
        .from("notebook_subtopics")
        .select("*")
        .eq("user_id", userId)
        .eq("topic_id", body.topic_id)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true });

      if (error) throw error;

      return reply(
        {
          success: true,
          subtopics: data || [],
        },
        200,
        headers,
      );
    }

    if (action === "create-subtopic") {
      const title = text(body.title, 180);

      if (
        !title ||
        !validId(body.topic_id) ||
        !(await ownedTopic(body.topic_id))
      ) {
        return fail("Tema ou título inválido.");
      }

      const { data, error } = await db
        .from("notebook_subtopics")
        .insert({
          user_id: userId,
          topic_id: body.topic_id,
          title,
          description: text(body.description, 2000),
          sort_order: int(body.sort_order),
        })
        .select()
        .single();

      if (error) throw error;

      return reply(
        {
          success: true,
          subtopic: data,
        },
        200,
        headers,
      );
    }

    if (
      action === "rename-subtopic" ||
      action === "update-subtopic"
    ) {
      if (!validId(body.id)) {
        return fail("Identificador do subtópico inválido.");
      }

      const patch: Json = {
        updated_at: new Date().toISOString(),
      };

      if (body.title !== undefined) {
        patch.title = text(body.title, 180);

        if (!patch.title) {
          return fail("Informe o título do subtópico.");
        }
      }

      if (body.description !== undefined) {
        patch.description = text(body.description, 2000);
      }

      if (body.sort_order !== undefined) {
        patch.sort_order = int(body.sort_order);
      }

      if (body.topic_id !== undefined) {
        if (
          !validId(body.topic_id) ||
          !(await ownedTopic(body.topic_id))
        ) {
          return fail("Tema inválido.");
        }

        patch.topic_id = body.topic_id;
      }

      const { data, error } = await db
        .from("notebook_subtopics")
        .update(patch)
        .eq("id", body.id)
        .eq("user_id", userId)
        .select()
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return fail("Subtópico não encontrado.", 404);
      }

      return reply(
        {
          success: true,
          subtopic: data,
        },
        200,
        headers,
      );
    }

    if (action === "delete-subtopic") {
      if (!validId(body.id)) {
        return fail("Identificador do subtópico inválido.");
      }

      const { data, error } = await db
        .from("notebook_subtopics")
        .delete()
        .eq("id", body.id)
        .eq("user_id", userId)
        .select("id")
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return fail("Subtópico não encontrado.", 404);
      }

      return reply({ success: true }, 200, headers);
    }

    if (action === "reorder-subtopics") {
      if (
        !validId(body.topic_id) ||
        !(await ownedTopic(body.topic_id)) ||
        !Array.isArray(body.items) ||
        body.items.length > 300
      ) {
        return fail("Lista de subtópicos inválida.");
      }

      for (const item of body.items) {
        if (!validId(item?.id)) {
          return fail("A lista contém um subtópico inválido.");
        }

        const { data, error } = await db
          .from("notebook_subtopics")
          .select("id")
          .eq("id", item.id)
          .eq("topic_id", body.topic_id)
          .eq("user_id", userId)
          .maybeSingle();

        if (error) throw error;

        if (!data) {
          return fail(
            "A lista contém um subtópico de outro tema.",
            403,
          );
        }
      }

      for (const item of body.items) {
        const { error } = await db
          .from("notebook_subtopics")
          .update({
            sort_order: int(item.sort_order),
            updated_at: new Date().toISOString(),
          })
          .eq("id", item.id)
          .eq("topic_id", body.topic_id)
          .eq("user_id", userId);

        if (error) throw error;
      }

      return reply({ success: true }, 200, headers);
    }

    /* =====================================================
       ESTUDOS E REFERÊNCIAS ASSOCIADAS
    ===================================================== */

    if (action === "study-list-notebook-notes") {
      if (
        !validId(body.notebook_id) ||
        !(await ownedNotebook(body.notebook_id))
      ) {
        return fail(
          "Caderno inválido ou não pertence a esta conta.",
        );
      }

      const { data, error } = await db
        .from("study_notes")
        .select("*")
        .eq("user_id", userId)
        .eq("notebook_id", body.notebook_id)
        .order("updated_at", { ascending: false });

      if (error) throw error;

      return reply(
        {
          success: true,
          notes: data || [],
        },
        200,
        headers,
      );
    }

    if (action === "study-list-notes") {
      const { data, error } = await db
        .from("study_notes")
        .select("*")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false });

      if (error) throw error;

      return reply(
        {
          success: true,
          notes: data || [],
        },
        200,
        headers,
      );
    }

    if (
      action === "study-create-note" ||
      action === "study-update-note"
    ) {
      const updating = action === "study-update-note";

      if (
        updating &&
        (
          !validId(body.id) ||
          !(await ownedNote(body.id))
        )
      ) {
        return fail("Estudo não encontrado.", 404);
      }

      const payload =
        body.note && typeof body.note === "object"
          ? body.note
          : body;

      const title = text(payload.title, 180);
      const content = text(payload.content, 50000) ?? "";

      if (!title) {
        return fail("Informe o título do estudo.");
      }

      if (
        payload.notebook_id == null ||
        !validId(payload.notebook_id)
      ) {
        return fail("Selecione um caderno para o estudo.");
      }

      await checkStudyRelations(payload);

      const row = {
        title,
        content,
        summary: text(payload.summary, 5000),
        bible_reference: text(payload.bible_reference, 250),
        notebook_id: payload.notebook_id,
        topic_id: payload.topic_id || null,
        subtopic_id: payload.subtopic_id || null,
        updated_at: new Date().toISOString(),
      };

      let saved: Json;

      if (updating) {
        const { data, error } = await db
          .from("study_notes")
          .update(row)
          .eq("id", body.id)
          .eq("user_id", userId)
          .select()
          .maybeSingle();

        if (error) throw error;

        if (!data) {
          return fail("Estudo não encontrado.", 404);
        }

        saved = data;
      } else {
        const { data, error } = await db
          .from("study_notes")
          .insert({
            ...row,
            user_id: userId,
          })
          .select()
          .single();

        if (error) throw error;

        saved = data;
      }

      if (Array.isArray(payload.references)) {
        if (updating) {
          const { error: deleteRefsError } = await db
            .from("study_note_references")
            .delete()
            .eq("study_note_id", saved.id)
            .eq("user_id", userId);

          if (deleteRefsError) throw deleteRefsError;
        }

        const refs = payload.references
          .filter(
            (r: any) =>
              typeof r?.bible_reference === "string" &&
              r.bible_reference.trim(),
          )
          .map((r: any) => ({
            user_id: userId,
            study_note_id: saved.id,
            bible_reference: String(r.bible_reference)
              .trim()
              .slice(0, 250),
            note: text(r.note, 2000),
          }));

        if (refs.length) {
          const { error } = await db
            .from("study_note_references")
            .insert(refs);

          if (error) throw error;
        }
      }

      const { data: refs, error: refsError } = await db
        .from("study_note_references")
        .select("id,bible_reference,note,created_at")
        .eq("user_id", userId)
        .eq("study_note_id", saved.id)
        .order("created_at", { ascending: true });

      if (refsError) throw refsError;

      return reply(
        {
          success: true,
          note: {
            ...saved,
            references: refs || [],
          },
        },
        200,
        headers,
      );
    }

    if (action === "study-get-note") {
      if (!validId(body.id)) {
        return fail("Identificador do estudo inválido.");
      }

      const { data, error } = await db
        .from("study_notes")
        .select("*")
        .eq("id", body.id)
        .eq("user_id", userId)
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return fail("Estudo não encontrado.", 404);
      }

      const { data: refs, error: refsError } = await db
        .from("study_note_references")
        .select("id,bible_reference,note,created_at")
        .eq("study_note_id", body.id)
        .eq("user_id", userId)
        .order("created_at", { ascending: true });

      if (refsError) throw refsError;

      return reply(
        {
          success: true,
          note: {
            ...data,
            references: refs || [],
          },
          ...data,
          references: refs || [],
        },
        200,
        headers,
      );
    }

    if (action === "study-delete-note") {
      if (!validId(body.id)) {
        return fail("Identificador do estudo inválido.");
      }

      const { data, error } = await db
        .from("study_notes")
        .delete()
        .eq("id", body.id)
        .eq("user_id", userId)
        .select("id")
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return fail("Estudo não encontrado.", 404);
      }

      return reply({ success: true }, 200, headers);
    }

    if (action === "study-add-reference") {
      if (
        !validId(body.study_note_id) ||
        !(await ownedNote(body.study_note_id))
      ) {
        return fail(
          "Estudo inválido ou não pertence a esta conta.",
        );
      }

      const bible_reference = text(
        body.bible_reference,
        250,
      );

      if (!bible_reference) {
        return fail("Informe a referência bíblica.");
      }

      const { data, error } = await db
        .from("study_note_references")
        .insert({
          user_id: userId,
          study_note_id: body.study_note_id,
          bible_reference,
          note: text(body.note, 2000),
        })
        .select()
        .single();

      if (error) throw error;

      return reply(
        {
          success: true,
          reference: data,
        },
        200,
        headers,
      );
    }

    if (action === "study-remove-reference") {
      if (!validId(body.id)) {
        return fail("Identificador da referência inválido.");
      }

      const { data, error } = await db
        .from("study_note_references")
        .delete()
        .eq("id", body.id)
        .eq("user_id", userId)
        .select("id")
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return fail("Referência não encontrada.", 404);
      }

      return reply({ success: true }, 200, headers);
    }

    // Compatibilidade com chamadas antigas.
    if (
      action === "study-link-note" ||
      action === "study-unlink-note"
    ) {
      return fail(
        "A associação agora é study_notes.notebook_id. Edite o estudo e selecione um único caderno.",
        409,
      );
    }

    /* =====================================================
       REFERÊNCIAS CRUZADAS BÍBLICAS COMPARTILHADAS
    ===================================================== */


    if (
      action === "get-bible-cross-references" ||
      action === "list-bible-cross-references"
    ) {
      const source = parseBibleSource(body);

      if (!source) {
        return fail("Informe uma referência bíblica válida.");
      }

      // O índice composto da tabela começa por source_book_code.
      // Consultamos as grafias comuns do mesmo código (GEN, Gen, gen)
      // para preservar o uso do índice e compatibilidade com o TSV do dataset.
      const bookCodeVariants = [
        source.bookCode,
        source.bookCode.toLowerCase(),
        `${source.bookCode.charAt(0)}${source.bookCode.slice(1).toLowerCase()}`,
      ];

      const { data, error } = await db
        .from("bible_cross_references")
        .select(`
          id,
          source_book_code,
          source_chapter,
          source_verse,
          anchor_text,
          anchor_language,
          anchor_translation,
          reference_list,
          source_name,
          source_url,
          source_license,
          dataset_version,
          created_at,
          anchor_sort
        `)
        .in("source_book_code", [...new Set(bookCodeVariants)])
        .eq("source_chapter", source.chapter)
        .eq("source_verse", source.verse)
        .order("anchor_sort", { ascending: true })
        .order("id", { ascending: true });

      if (error) throw error;

      const references = flattenBibleCrossReferences(data || []);

      return reply(
        {
          success: true,
          references,
        },
        200,
        headers
      );
    }


    
    if (action === "search-bible-cross-references") {
      const term = text(body.query, 120);

      if (!term) {
        return reply(
          {
            success: true,
            references: [],
          },
          200,
          headers
        );
      }

      const { data, error } = await db.rpc(
        "search_bible_cross_references",
        {
          search_term: term,
          result_limit: 100,
        }
      );

      if (error) throw error;

      const references = flattenBibleCrossReferences(data || []);

      return reply(
        {
          success: true,
          references,
        },
        200,
        headers
      );
    }


    /* =====================================================
       REFERÊNCIAS CRUZADAS PESSOAIS
    ===================================================== */

    if (action === "list-personal-cross-references") {
      const { data, error } = await db
        .from("personal_cross_references")
        .select(
          "id,source_reference,target_reference,explanation,created_at,updated_at",
        )
        .eq("user_id", userId)
        .order("updated_at", { ascending: false });

      if (error) throw error;

      return reply(
        {
          success: true,
          references: (data || []).map(personalToLegacy),
        },
        200,
        headers,
      );
    }

    if (action === "search-personal-cross-references") {
      const term = text(body.query, 120);

      if (!term) {
        return reply(
          {
            success: true,
            references: [],
          },
          200,
          headers,
        );
      }

      const safe = term.replace(/[,%()]/g, " ").trim();

      const { data, error } = await db
        .from("personal_cross_references")
        .select(
          "id,source_reference,target_reference,explanation,created_at,updated_at",
        )
        .eq("user_id", userId)
        .or(
          `source_reference.ilike.%${safe}%,target_reference.ilike.%${safe}%,explanation.ilike.%${safe}%`,
        )
        .limit(100);

      if (error) throw error;

      return reply(
        {
          success: true,
          references: (data || []).map(personalToLegacy),
        },
        200,
        headers,
      );
    }

    if (
      action === "create-personal-cross-reference" ||
      action === "update-personal-cross-reference"
    ) {
      const input = body.reference || {};

      const source_reference =
        text(input.source_reference, 250) ||
        passageFromLegacy(input, "source");

      const target_reference =
        text(input.target_reference, 250) ||
        passageFromLegacy(input, "related");

      if (!source_reference || !target_reference) {
        return fail("Informe as duas referências bíblicas.");
      }

      const explanation = packPersonalExplanation(input);

      if (action === "create-personal-cross-reference") {
        const { data, error } = await db
          .from("personal_cross_references")
          .insert({
            user_id: userId,
            source_reference,
            target_reference,
            explanation,
          })
          .select()
          .single();

        if (error) throw error;

        return reply(
          {
            success: true,
            reference: personalToLegacy(data),
          },
          200,
          headers,
        );
      }

      if (!validId(body.id)) {
        return fail("Identificador inválido.");
      }

      const { data, error } = await db
        .from("personal_cross_references")
        .update({
          source_reference,
          target_reference,
          explanation,
          updated_at: new Date().toISOString(),
        })
        .eq("id", body.id)
        .eq("user_id", userId)
        .select()
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return fail(
          "Referência pessoal não encontrada.",
          404,
        );
      }

      return reply(
        {
          success: true,
          reference: personalToLegacy(data),
        },
        200,
        headers,
      );
    }

    if (action === "delete-personal-cross-reference") {
      if (!validId(body.id)) {
        return fail("Identificador inválido.");
      }

      const { data, error } = await db
        .from("personal_cross_references")
        .delete()
        .eq("id", body.id)
        .eq("user_id", userId)
        .select("id")
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return fail(
          "Referência pessoal não encontrada.",
          404,
        );
      }

      return reply({ success: true }, 200, headers);
    }

    /* =====================================================
       ORAÇÕES E REFLEXÕES
    ===================================================== */

    if (action === "prayer-reflection-list") {
      const { data, error } = await db
        .from("prayer_reflections")
        .select("*")
        .eq("user_id", userId)
        .order("entry_date", { ascending: false })
        .order("created_at", { ascending: false });

      if (error) throw error;

      return reply(
        {
          success: true,
          entries: (data || []).map(prayerToFrontend),
        },
        200,
        headers,
      );
    }

    if (action === "prayer-reflection-get") {
      if (!validId(body.id)) {
        return fail("Identificador inválido.");
      }

      const { data, error } = await db
        .from("prayer_reflections")
        .select("*")
        .eq("id", body.id)
        .eq("user_id", userId)
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return fail("Registro não encontrado.", 404);
      }

      return reply(
        {
          success: true,
          entry: prayerToFrontend(data),
        },
        200,
        headers,
      );
    }

    if (
      action === "prayer-reflection-create" ||
      action === "prayer-reflection-update"
    ) {
      const entry = body.entry || {};

      if (
        !["prayer", "reflection"].includes(entry.type) ||
        typeof entry.content !== "string" ||
        !entry.content.trim()
      ) {
        return fail(
          "Tipo e conteúdo são obrigatórios.",
        );
      }

      const entryDate =
        text(entry.entry_date, 10) ||
        new Date().toISOString().slice(0, 10);

      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(entryDate) ||
        Number.isNaN(
          Date.parse(`${entryDate}T00:00:00Z`),
        ) ||
        new Date(`${entryDate}T00:00:00Z`)
          .toISOString()
          .slice(0, 10) !== entryDate
      ) {
        return fail("Data do registro inválida.");
      }

      const row = {
        user_id: userId,
        entry_type: entry.type,
        title: text(entry.title, 180),
        content: text(entry.content, 20000),
        entry_date: entryDate,
        category: text(entry.category, 100),
        bible_reference: text(entry.bible_reference, 250),
        observations: text(
          entry.additional_notes ?? entry.observations,
          10000,
        ),
        updated_at: new Date().toISOString(),
      };

      if (action === "prayer-reflection-create") {
        const { data, error } = await db
          .from("prayer_reflections")
          .insert(row)
          .select()
          .single();

        if (error) throw error;

        return reply(
          {
            success: true,
            entry: prayerToFrontend(data),
          },
          200,
          headers,
        );
      }

      if (!validId(body.id)) {
        return fail("Identificador inválido.");
      }

      const { data, error } = await db
        .from("prayer_reflections")
        .update(row)
        .eq("id", body.id)
        .eq("user_id", userId)
        .select()
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return fail("Registro não encontrado.", 404);
      }

      return reply(
        {
          success: true,
          entry: prayerToFrontend(data),
        },
        200,
        headers,
      );
    }

    if (action === "prayer-reflection-delete") {
      if (!validId(body.id)) {
        return fail("Identificador inválido.");
      }

      const { data, error } = await db
        .from("prayer_reflections")
        .delete()
        .eq("id", body.id)
        .eq("user_id", userId)
        .select("id")
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return fail("Registro não encontrado.", 404);
      }

      return reply({ success: true }, 200, headers);
    }

    /* =====================================================
       PREGAÇÕES
    ===================================================== */

    if (action === "sermon-theme-list") {
      const { data, error } = await db
        .from("sermon_themes")
        .select("*")
        .eq("user_id", userId)
        .order("title", { ascending: true });

      if (error) throw error;

      return reply(
        {
          success: true,
          themes: data || [],
        },
        200,
        headers,
      );
    }

    if (
      action === "sermon-theme-create" ||
      action === "sermon-theme-update"
    ) {
      const title = text(
        body.theme?.title ?? body.title,
        180,
      );

      if (!title) {
        return fail("Informe o título do tema.");
      }

      const row = {
        title,
        description: text(
          body.theme?.description ?? body.description,
          5000,
        ),
        category: text(
          body.theme?.category ?? body.category,
          100,
        ),
        updated_at: new Date().toISOString(),
      };

      if (action === "sermon-theme-create") {
        const { data, error } = await db
          .from("sermon_themes")
          .insert({
            ...row,
            user_id: userId,
          })
          .select()
          .single();

        if (error) throw error;

        return reply(
          {
            success: true,
            theme: data,
          },
          200,
          headers,
        );
      }

      if (!validId(body.id)) {
        return fail("Identificador do tema inválido.");
      }

      const { data, error } = await db
        .from("sermon_themes")
        .update(row)
        .eq("id", body.id)
        .eq("user_id", userId)
        .select()
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return fail("Tema não encontrado.", 404);
      }

      return reply(
        {
          success: true,
          theme: data,
        },
        200,
        headers,
      );
    }

    if (action === "sermon-theme-delete") {
      if (!validId(body.id)) {
        return fail("Identificador do tema inválido.");
      }

      const { data, error } = await db
        .from("sermon_themes")
        .delete()
        .eq("id", body.id)
        .eq("user_id", userId)
        .select("id")
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return fail("Tema não encontrado.", 404);
      }

      return reply({ success: true }, 200, headers);
    }

    if (
      [
        "sermon-list",
        "sermon-get",
        "sermon-create",
        "sermon-update",
        "sermon-delete",
      ].includes(action)
    ) {
      if (action === "sermon-list") {
        const { data, error } = await db
          .from("sermons")
          .select(
            "*,sermon_themes(id,title,description,category)",
          )
          .eq("user_id", userId)
          .order("updated_at", { ascending: false });

        if (error) throw error;

        const sermons = await Promise.all(
          (data || []).map((s: Json) =>
            sermonToFrontend(db, userId, s)
          ),
        );

        return reply(
          {
            success: true,
            sermons,
          },
          200,
          headers,
        );
      }

      if (action === "sermon-delete") {
        if (!validId(body.id)) {
          return fail("Identificador da pregação inválido.");
        }

        const { data, error } = await db
          .from("sermons")
          .delete()
          .eq("id", body.id)
          .eq("user_id", userId)
          .select("id")
          .maybeSingle();

        if (error) throw error;

        if (!data) {
          return fail("Pregação não encontrada.", 404);
        }

        return reply({ success: true }, 200, headers);
      }

      if (action === "sermon-get") {
        if (!validId(body.id)) {
          return fail("Identificador da pregação inválido.");
        }

        const { data, error } = await db
          .from("sermons")
          .select(
            "*,sermon_themes(id,title,description,category)",
          )
          .eq("id", body.id)
          .eq("user_id", userId)
          .maybeSingle();

        if (error) throw error;

        if (!data) {
          return fail("Pregação não encontrada.", 404);
        }

        return reply(
          {
            success: true,
            sermon: await sermonToFrontend(
              db,
              userId,
              data,
            ),
          },
          200,
          headers,
        );
      }

      const sermon = body.sermon || {};
      const title = text(sermon.title, 180);

      if (!title) {
        return fail("Informe o título da pregação.");
      }

      const themeTitle = text(
        sermon.theme_name ?? sermon.theme,
        180,
      );

      let themeId: string | null = null;

      if (themeTitle) {
        const { data: existing, error: themeError } =
          await db
            .from("sermon_themes")
            .select("id")
            .eq("user_id", userId)
            .eq("title", themeTitle)
            .maybeSingle();

        if (themeError) throw themeError;

        if (existing) {
          themeId = existing.id;

          const themePatch: Json = {
            updated_at: new Date().toISOString(),
          };

          if (
            sermon.theme_description !== undefined ||
            sermon.theme_biblical_approach !== undefined
          ) {
            themePatch.description = text(
              sermon.theme_description ??
                sermon.theme_biblical_approach,
              5000,
            );
          }

          if (
            sermon.theme_category !== undefined ||
            sermon.category !== undefined
          ) {
            themePatch.category = text(
              sermon.theme_category ?? sermon.category,
              100,
            );
          }

          if (Object.keys(themePatch).length > 1) {
            const { error } = await db
              .from("sermon_themes")
              .update(themePatch)
              .eq("id", themeId)
              .eq("user_id", userId);

            if (error) throw error;
          }
        } else {
          const { data: created, error } = await db
            .from("sermon_themes")
            .insert({
              user_id: userId,
              title: themeTitle,
              description: text(
                sermon.theme_description ??
                  sermon.theme_biblical_approach,
                5000,
              ),
              category: text(
                sermon.theme_category ?? sermon.category,
                100,
              ),
            })
            .select("id")
            .single();

          if (error) throw error;

          themeId = created.id;
        }
      }

      const studyIds: string[] = Array.isArray(body.study_ids)
        ? [...new Set(body.study_ids)]
        : [];

      if (studyIds.some((id) => !validId(id))) {
        return fail(
          "A lista de estudos contém identificadores inválidos.",
        );
      }

      if (studyIds.length) {
        const { data: ownedStudies, error } = await db
          .from("study_notes")
          .select("id")
          .eq("user_id", userId)
          .in("id", studyIds);

        if (error) throw error;

        if ((ownedStudies || []).length !== studyIds.length) {
          return fail(
            "Um ou mais estudos não pertencem a esta conta.",
            403,
          );
        }
      }

      const meta = {
        audience: text(sermon.audience, 1000),
        biblical_references: text(
          sermon.biblical_references,
          5000,
        ),
        main_points: text(sermon.main_points, 10000),
        applications: text(sermon.applications, 10000),
        personal_notes: text(sermon.personal_notes, 10000),
      };

      const notesText =
        `__NOSSO_VIVER_META__${JSON.stringify(meta)}\n${
          text(sermon.notes ?? sermon.personal_notes, 10000) || ""
        }`;

      const row = {
        user_id: userId,
        theme_id: themeId,
        title,
        central_text: text(
          sermon.main_passage ?? sermon.central_text,
          1000,
        ),
        objective: text(sermon.objective, 5000),
        introduction: text(sermon.introduction, 10000),
        development: text(
          sermon.development ?? sermon.main_points,
          20000,
        ),
        conclusion: text(sermon.conclusion, 10000),
        notes: notesText,
        imported_study_ids: studyIds,
        updated_at: new Date().toISOString(),
      };

      if (action === "sermon-create") {
        const { data, error } = await db
          .from("sermons")
          .insert(row)
          .select(
            "*,sermon_themes(id,title,description,category)",
          )
          .single();

        if (error) throw error;

        return reply(
          {
            success: true,
            sermon: await sermonToFrontend(
              db,
              userId,
              data,
            ),
          },
          200,
          headers,
        );
      }

      if (!validId(body.id)) {
        return fail("Identificador da pregação inválido.");
      }

      const { data, error } = await db
        .from("sermons")
        .update(row)
        .eq("id", body.id)
        .eq("user_id", userId)
        .select(
          "*,sermon_themes(id,title,description,category)",
        )
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return fail("Pregação não encontrada.", 404);
      }

      return reply(
        {
          success: true,
          sermon: await sermonToFrontend(
            db,
            userId,
            data,
          ),
        },
        200,
        headers,
      );
    }

    /* =====================================================
       YOUVERSION
    ===================================================== */

    if (
      [
        "test-nvi-passage",
        "list-bible-versions",
        "get-bible-index",
        "get-bible-passage",
      ].includes(action)
    ) {
      const appKey = Deno.env.get("YOUVERSION_APP_KEY");

      const bibleId = Number(
        Deno.env.get("YOUVERSION_BIBLE_ID") || "129",
      );

      if (!appKey) {
        return reply(
          {
            error:
              "YOUVERSION_APP_KEY não configurada nos secrets da Edge Function.",
          },
          500,
          headers,
        );
      }

      if (
        !Number.isInteger(bibleId) ||
        bibleId <= 0
      ) {
        return reply(
          {
            error: "YOUVERSION_BIBLE_ID inválido.",
          },
          500,
          headers,
        );
      }

      const controller = new AbortController();

      const timeout = setTimeout(
        () => controller.abort(),
        30000,
      );

      try {
        if (action === "list-bible-versions") {
          const url = new URL(
            "https://api.youversion.com/v1/bibles",
          );

          url.searchParams.append(
            "language_ranges[]",
            "pt",
          );

          const r = await fetch(url, {
            headers: {
              "X-YVP-App-Key": appKey,
              Accept: "application/json",
            },
            signal: controller.signal,
          });

          if (!r.ok) {
            return reply(
              {
                error: "Falha ao consultar versões bíblicas.",
                status: r.status,
              },
              502,
              headers,
            );
          }

          const json = await r.json();

          return reply(
            {
              success: true,
              versions: (json.data || []).map((b: Json) => ({
                id: b.id,
                abbreviation: b.abbreviation,
                localized_abbreviation:
                  b.localized_abbreviation,
                title: b.title,
                localized_title: b.localized_title,
                language_tag: b.language_tag,
                publisher_name: b.publisher_name,
                copyright: b.copyright,
              })),
            },
            200,
            headers,
          );
        }

        if (action === "get-bible-index") {
          const r = await fetch(
            `https://api.youversion.com/v1/bibles/${bibleId}/index`,
            {
              headers: {
                "X-YVP-App-Key": appKey,
                Accept: "application/json",
              },
              signal: controller.signal,
            },
          );

          if (!r.ok) {
            return reply(
              {
                error: "Falha ao carregar o índice bíblico.",
                status: r.status,
              },
              502,
              headers,
            );
          }

          return reply(
            {
              success: true,
              bibleId,
              index: await r.json(),
            },
            200,
            headers,
          );
        }

        if (action === "test-nvi-passage") {
          const r = await fetch(
            `https://api.youversion.com/v1/bibles/${bibleId}/passages/JHN.3.16?format=text`,
            {
              headers: {
                "X-YVP-App-Key": appKey,
                Accept: "application/json",
              },
              signal: controller.signal,
            },
          );

          if (!r.ok) {
            return reply(
              {
                error: "Falha ao testar a versão bíblica.",
                status: r.status,
              },
              502,
              headers,
            );
          }

          return reply(
            {
              success: true,
              passage: await r.json(),
            },
            200,
            headers,
          );
        }

        const passageId = body.passageId;

        if (
          typeof passageId !== "string" ||
          !/^[A-Z0-9]{3}\.\d+(?:\.\d+(?:-\d+)?)?$/.test(
            passageId,
          )
        ) {
          return fail("Referência bíblica inválida.");
        }

        const api = new ApiClient({ appKey });
        const bible = new BibleClient(api);

        let displayTimer: number | undefined;

        const display = await Promise.race([
          bible.getPassageDisplay({
            versionId: bibleId,
            passageId,
            includeHeadings: true,
            includeNotes: true,
          }),

          new Promise((_, reject) => {
            displayTimer = setTimeout(
              () => reject(new Error("YouVersion timeout")),
              24000,
            );
          }),
        ]).finally(() => {
          if (displayTimer !== undefined) {
            clearTimeout(displayTimer);
          }
        }) as Json;

        const attribution =
          typeof display?.attribution?.text === "string"
            ? display.attribution.text.trim()
            : "";

        if (!display?.html || !attribution) {
          return reply(
            {
              error:
                "A YouVersion não retornou o conteúdo e a atribuição obrigatória desta versão.",
            },
            502,
            headers,
          );
        }

        return reply(
          {
            success: true,
            passage: {
              id: passageId,
              reference: display.reference || passageId,
              content: display.html,
            },
            attribution,
            stylesheets: Array.isArray(display.stylesheets)
              ? display.stylesheets
              : [],
            containerAttributes:
              display.containerAttributes &&
              typeof display.containerAttributes === "object"
                ? display.containerAttributes
                : {},
          },
          200,
          headers,
        );
      } catch (error) {
        console.error(
          "YouVersion request failed",
          error,
        );

        return reply(
          {
            error:
              (
                error instanceof DOMException &&
                error.name === "AbortError"
              ) ||
              (
                error instanceof Error &&
                error.message.includes("timeout")
              )
                ? "A YouVersion demorou demais para responder."
                : "Falha ao consultar a YouVersion.",
          },
          502,
          headers,
        );
      } finally {
        clearTimeout(timeout);
      }
    }

    /* =====================================================
       PODCAST — RSS
    ===================================================== */

    if (action === "get-latest-podcast-episode") {
      const controller = new AbortController();

      const timeout = setTimeout(
        () => controller.abort(),
        12000,
      );

      try {
        const r = await fetch(PODCAST_RSS_URL, {
          headers: {
            Accept:
              "application/rss+xml, application/xml, text/xml",
          },
          signal: controller.signal,
        });

        if (!r.ok) {
          return reply(
            {
              error: "Não foi possível carregar o podcast.",
              status: r.status,
            },
            502,
            headers,
          );
        }

        const xml = await r.text();

        const items = [
          ...xml.matchAll(
            /<item\b[^>]*>([\s\S]*?)<\/item>/gi,
          ),
        ]
          .slice(0, 100)
          .map((match) => {
            const item = match[1];

            return {
              title: xmlTag(item, "title") || "Episódio",
              description: cleanHtmlText(
                xmlTag(item, "description") ||
                  xmlTag(item, "itunes:summary"),
              ),
              pub_date: xmlTag(item, "pubDate"),
              audio_url: xmlAttr(
                item,
                "enclosure",
                "url",
              ),
              image_url:
                xmlAttr(item, "itunes:image", "href") ||
                xmlAttr(xml, "itunes:image", "href"),
              episode_url: xmlTag(item, "link"),
            };
          });

        if (!items.length) {
          return reply(
            {
              error: "O feed não contém episódios.",
            },
            502,
            headers,
          );
        }

        return reply(
          {
            success: true,
            episode: items[0],
            episodes: items,
          },
          200,
          headers,
        );
      } catch (error) {
        console.error("Podcast RSS error", error);

        return reply(
          {
            error: "Falha ao consultar o feed do podcast.",
          },
          502,
          headers,
        );
      } finally {
        clearTimeout(timeout);
      }
    }

    /* =====================================================
       STORAGE — IMAGENS DOS CADERNOS
    ===================================================== */

    if (
      action === "upload-notebook-image" ||
      action === "get-notebook-image-urls"
    ) {
      const bucket = Deno.env.get(
        "NOTEBOOK_IMAGES_BUCKET",
      );

      if (!bucket) {
        return fail(
          "O bucket de imagens ainda não foi confirmado/configurado no projeto Supabase.",
          503,
        );
      }

      const subtopicId = body.subtopic_id;

      if (!validId(subtopicId)) {
        return fail("Subtópico inválido.");
      }

      const { data: subtopic, error: subtopicError } =
        await db
          .from("notebook_subtopics")
          .select("id")
          .eq("id", subtopicId)
          .eq("user_id", userId)
          .maybeSingle();

      if (subtopicError) throw subtopicError;

      if (!subtopic) {
        return fail(
          "Subtópico não encontrado nesta conta.",
          404,
        );
      }

      const prefix = `${userId}/${subtopicId}/`;

      if (action === "upload-notebook-image") {
        const imageBase64 =
          typeof body.image === "string"
            ? body.image
            : "";

        const imageType =
          typeof body.image_type === "string"
            ? body.image_type
            : "";

        const extensions: Record<string, string> = {
          "image/jpeg": "jpg",
          "image/png": "png",
          "image/webp": "webp",
        };

        const extension = extensions[imageType];

        if (
          !extension ||
          !imageBase64 ||
          imageBase64.length > 6_000_000 ||
          !/^[A-Za-z0-9+/]*={0,2}$/.test(imageBase64)
        ) {
          return fail(
            "Arquivo de imagem inválido ou acima do limite de 4 MB.",
          );
        }

        let imageData: Uint8Array;

        try {
          imageData = Uint8Array.from(
            atob(imageBase64),
            (c) => c.charCodeAt(0),
          );
        } catch {
          return fail("Não foi possível ler a imagem.");
        }

        if (
          !imageData.length ||
          imageData.length > 4 * 1024 * 1024
        ) {
          return fail(
            "Imagem vazia ou maior que 4 MB.",
            413,
          );
        }

        const path =
          `${prefix}${crypto.randomUUID()}.${extension}`;

        const { data, error } = await db.storage
          .from(bucket)
          .upload(path, imageData, {
            contentType: imageType,
            upsert: false,
          });

        if (error) throw error;

        const { data: signed, error: signedError } =
          await db.storage
            .from(bucket)
            .createSignedUrl(data.path, 60 * 60);

        if (signedError) {
          await db.storage
            .from(bucket)
            .remove([data.path]);

          throw signedError;
        }

        return reply(
          {
            success: true,
            path: data.path,
            image_url: signed.signedUrl,
          },
          200,
          headers,
        );
      }

      const paths = body.paths;

      if (
        !Array.isArray(paths) ||
        paths.length > 50 ||
        !paths.every(
          (path: unknown) =>
            typeof path === "string" &&
            path.startsWith(prefix) &&
            new RegExp(
              `^${userId}/${subtopicId}/[0-9a-f-]{36}\\.(jpg|png|webp)$`,
              "i",
            ).test(path),
        )
      ) {
        return fail("Caminho de imagem inválido.");
      }

      const images = await Promise.all(
        [...new Set(paths)].map(async (path: string) => {
          const { data, error } = await db.storage
            .from(bucket)
            .createSignedUrl(path, 60 * 60);

          if (error) throw error;

          return {
            path,
            image_url: data.signedUrl,
          };
        }),
      );

      return reply(
        {
          success: true,
          images,
        },
        200,
        headers,
      );
    }

    /* =====================================================
       AÇÕES NÃO IMPLEMENTADAS
    ===================================================== */

    const unsupported = new Set([
      "list-documents",
      "get-document",
      "create-document",
      "update-document",
      "delete-document",
      "list-collection",
      "create-collection-item",
      "update-collection-item",
      "delete-collection-item",
      "list",
      "create",
      "update-memory",
      "delete",
      "list-poems",
      "create-poem",
      "update-poem",
      "delete-poem",
    ]);

    if (unsupported.has(action)) {
      return fail(
        `A ação '${action}' depende de uma tabela/bucket ainda não confirmado no schema atual.`,
        501,
      );
    }

    return fail(
      `Ação não implementada: ${action}.`,
      404,
    );
  } catch (error) {
    const code = readErrorField(error, "code");
    const details = readErrorField(error, "details");
    const hint = readErrorField(error, "hint");
    const message =
      error instanceof ApplicationError
        ? error.message
        : readErrorField(error, "message") ||
          (error instanceof Error ? error.message : null) ||
          (typeof error === "string" ? error : null) ||
          "Falha interna sem mensagem retornada pelo banco.";

    const status = error instanceof ApplicationError
      ? error.status
      : statusForDatabaseError(code);

    console.error("nosso-viver request failed", {
      action: actionForError,
      status,
      code,
      message,
      details,
      hint,
      error,
    });

    return reply(
      {
        success: false,
        error: message,
        code,
        details,
        hint,
        action: actionForError,
      },
      status,
      headers,
    );
  }
});

/* =========================================================
   FUNÇÕES AUXILIARES
========================================================= */

function prayerToFrontend(row: Json): Json {
  return {
    ...row,
    type: row.entry_type,
    additional_notes: row.observations,
  };
}

function passageFromLegacy(
  input: Json,
  prefix: "source" | "related",
): string | null {
  const book = input[`${prefix}_book_id`];
  const chapter = Number(input[`${prefix}_chapter`]);
  const verse = Number(input[`${prefix}_verse`]);

  if (
    typeof book !== "string" ||
    !/^[A-Z0-9]{3}$/.test(book) ||
    !Number.isInteger(chapter) ||
    chapter < 1 ||
    !Number.isInteger(verse) ||
    verse < 1
  ) {
    return null;
  }

  return `${book}.${chapter}.${verse}`;
}

function packPersonalExplanation(input: Json): string {
  const meta = {
    title: text(input.title, 150),
    relationship_type: text(input.relationship_type, 100),
    personal_notes: text(input.personal_notes, 5000),
    tags: Array.isArray(input.tags)
      ? input.tags
          .filter((t: unknown) => typeof t === "string")
          .slice(0, 20)
      : [],
  };

  return (
    `__NV_PERSONAL_REF__${JSON.stringify(meta)}\n` +
    `${text(input.explanation, 10000) || ""}`
  );
}

function personalToLegacy(row: Json): Json {
  const raw = String(row.explanation || "");
  const marker = "__NV_PERSONAL_REF__";

  let meta: Json = {};
  let explanation = raw;

  if (raw.startsWith(marker)) {
    const end = raw.indexOf("\n");

    if (end > -1) {
      try {
        meta = JSON.parse(
          raw.slice(marker.length, end),
        );
      } catch {
        meta = {};
      }

      explanation = raw.slice(end + 1);
    }
  }

  const parse = (value: string) => {
    const m = value.match(
      /^([A-Z0-9]{3})\.(\d+)\.(\d+)$/,
    );

    return m
      ? {
          book: m[1],
          chapter: Number(m[2]),
          verse: Number(m[3]),
        }
      : {
          book: "",
          chapter: 1,
          verse: 1,
        };
  };

  const s = parse(row.source_reference || "");
  const t = parse(row.target_reference || "");

  return {
    ...row,
    source_book_id: s.book,
    source_chapter: s.chapter,
    source_verse: s.verse,
    related_book_id: t.book,
    related_chapter: t.chapter,
    related_verse: t.verse,
    title: meta.title || "",
    relationship_type:
      meta.relationship_type || "Conexão",
    personal_notes: meta.personal_notes || "",
    tags: meta.tags || [],
    explanation,
  };
}

async function sermonToFrontend(
  db: any,
  userId: string,
  row: Json,
): Promise<Json> {
  let meta: Json = {};
  let notes = String(row.notes || "");

  const prefix = "__NOSSO_VIVER_META__";

  if (notes.startsWith(prefix)) {
    const nl = notes.indexOf("\n");

    if (nl > -1) {
      try {
        meta = JSON.parse(
          notes.slice(prefix.length, nl),
        );
      } catch {
        meta = {};
      }

      notes = notes.slice(nl + 1);
    }
  }

  const studyIds: string[] =
    Array.isArray(row.imported_study_ids)
      ? row.imported_study_ids
      : [];

  let studies: Json[] = [];

  if (studyIds.length) {
    const { data, error } = await db
      .from("study_notes")
      .select("id,title,notebook_id")
      .eq("user_id", userId)
      .in("id", studyIds);

    if (error) throw error;
    studies = data || [];
  }

  const theme = Array.isArray(row.sermon_themes)
    ? row.sermon_themes[0]
    : row.sermon_themes;

  return {
    ...row,
    theme_name: theme?.title || "",
    theme_category: theme?.category || "",
    theme_description: theme?.description || "",
    theme_biblical_approach: theme?.description || "",
    category: theme?.category || "",
    main_passage: row.central_text || "",
    audience: meta.audience || "",
    biblical_references:
      meta.biblical_references || "",
    main_points:
      meta.main_points || row.development || "",
    applications: meta.applications || "",
    personal_notes: meta.personal_notes || notes,
    notes,
    study_ids: studyIds,
    studies,
  };
}
