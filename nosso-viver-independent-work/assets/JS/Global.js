/* =========================================
   NOSSO VIVER INDEPENDENTE — AUTENTICAÇÃO
   Supabase Auth individual (projeto novo).
========================================= */

const SUPABASE_URL = "mfluhwlihmwkkutrnbvc.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_i89P9632t9v9pluWOn24xw_rv5OmKxI";
const FUNCTION_URL = `${SUPABASE_URL}/functions/v1/nosso-viver`;

if (!window.supabase?.createClient) {
    throw new Error("A biblioteca do Supabase não foi carregada.");
}

const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
        auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
        }
    }
);

let currentSession = null;

function limparSessao() {
    currentSession = null;
}

const authScreen = document.getElementById("auth-screen");
const authViews = {
    home: document.getElementById("auth-home-view"),
    login: document.getElementById("auth-login-form"),
    signup: document.getElementById("auth-signup-form"),
    recovery: document.getElementById("auth-recovery-form")
};

function mostrarTelaAuth(view = "home") {
    Object.entries(authViews).forEach(([name, element]) => {
        if (element) element.hidden = name !== view;
    });
    Object.values(authViews).forEach((element) => {
        const status = element?.querySelector(".auth-status");
        if (status) { status.textContent = ""; delete status.dataset.type; }
    });
}

function informarAuth(formId, mensagem, tipo = "error") {
    const status = document.querySelector(`#${formId} .auth-status`);
    if (!status) return;
    status.textContent = mensagem;
    status.dataset.type = tipo;
}

function definirEstadoAutenticado(autenticado) {
    document.body.classList.toggle("auth-app-ready", autenticado);
    document.body.classList.toggle("auth-pending", !autenticado);
    if (authScreen) authScreen.hidden = autenticado;
}

async function garantirPerfil() {
    const { data: userData, error: userError } = await supabaseClient.auth.getUser();
    if (userError) throw userError;
    const user = userData?.user;
    if (!user) throw new Error("Não foi possível identificar sua conta.");

    const perfil = await requisicao("profile-get");
    if (perfil?.profile) return;

    const metadata = user.user_metadata || {};
    const username = String(metadata.username || (user.email || "usuario").split("@")[0])
        .toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 24);
    const nome = String(metadata.display_name || user.email?.split("@")[0] || "Usuário").slice(0, 80);
    if (username.length < 3) throw new Error("Não foi possível preparar seu perfil. Entre em contato com o suporte.");
    await requisicao("profile-update", { username, display_name: nome });
}

async function fazerLogin(email, password) {
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw error;
    currentSession = data.session;
    if (!currentSession?.access_token) throw new Error("Não foi possível iniciar sua sessão.");
    await garantirPerfil();
    return true;
}

async function criarConta({ display_name, username, email, password }) {
    const nomeExibicao = display_name.trim();
    const nomeUsuario = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(nomeUsuario)) {
        throw new Error("O nome de usuário deve ter de 3 a 24 caracteres: letras, números ou _.");
    }
    const { data, error } = await supabaseClient.auth.signUp({
        email: email.trim(), password,
        options: { data: { display_name: nomeExibicao, username: nomeUsuario } }
    });
    if (error) throw error;
    currentSession = data.session;
    if (currentSession?.access_token) {
        await requisicao("profile-update", { display_name: nomeExibicao, username: nomeUsuario });
        return { signedIn: true };
    }
    return { signedIn: false };
}

async function recuperarSenha(email) {
    const redirectTo = new URL("NossoViverEmDeus.html", window.location.href).href;
    const { error } = await supabaseClient.auth.resetPasswordForEmail(email.trim(), { redirectTo });
    if (error) throw error;
}

async function garantirLogin() {
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) console.error("Não foi possível recuperar a sessão:", error);
    currentSession = data?.session ?? null;
    return Boolean(currentSession?.access_token);
}

function configurarTelasAuth() {
    document.querySelectorAll("[data-auth-view]").forEach((button) => {
        button.addEventListener("click", () => {
            const view = button.dataset.authView;
            mostrarTelaAuth(view);
            if (view === "login") authViews.login?.querySelector('input[name="email"]')?.focus();
        });
    });

    authViews.login?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const button = form.querySelector('button[type="submit"]');
        const dados = new FormData(form);
        button.disabled = true; button.textContent = "Entrando...";
        try {
            await fazerLogin(String(dados.get("email")), String(dados.get("password")));
            definirEstadoAutenticado(true);
            form.reset();
            window.dispatchEvent(new CustomEvent("nosso-viver:authenticated"));
        } catch (error) {
            console.error("Erro no login:", error);
            informarAuth("auth-login-form", error.message || "Não foi possível entrar. Confira seus dados e tente novamente.");
        } finally { button.disabled = false; button.textContent = "Entrar"; }
    });

    authViews.signup?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const button = form.querySelector('button[type="submit"]');
        const dados = Object.fromEntries(new FormData(form).entries());
        button.disabled = true; button.textContent = "Criando conta...";
        try {
            const resultado = await criarConta(dados);
            form.reset();
            if (resultado.signedIn) {
                definirEstadoAutenticado(true);
                window.dispatchEvent(new CustomEvent("nosso-viver:authenticated"));
            } else {
                informarAuth("auth-signup-form", "Conta criada. Confira seu e-mail para confirmar o cadastro e, depois, entre com sua senha.", "success");
            }
        } catch (error) {
            console.error("Erro ao criar conta:", error);
            informarAuth("auth-signup-form", error.message || "Não foi possível criar sua conta.");
        } finally { button.disabled = false; button.textContent = "Criar minha conta"; }
    });

    authViews.recovery?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const button = form.querySelector('button[type="submit"]');
        const email = new FormData(form).get("email");
        button.disabled = true; button.textContent = "Enviando...";
        try {
            await recuperarSenha(String(email));
            informarAuth("auth-recovery-form", "Se o endereço estiver cadastrado, você receberá as instruções de recuperação.", "success");
        } catch (error) {
            console.error("Erro na recuperação de senha:", error);
            informarAuth("auth-recovery-form", error.message || "Não foi possível enviar as instruções.");
        } finally { button.disabled = false; button.textContent = "Enviar instruções"; }
    });
}

async function requisicao(action, dados = {}) {
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) throw error;

    currentSession = data?.session ?? null;
    if (!currentSession?.access_token) {
        throw new Error("Sua sessão expirou. Entre novamente.");
    }

    const resposta = await fetch(FUNCTION_URL, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "apikey": SUPABASE_PUBLISHABLE_KEY,
            "Authorization": `Bearer ${currentSession.access_token}`
        },
        body: JSON.stringify({ action, ...dados })
    });

    const texto = await resposta.text();
    let resultado;
    try {
        resultado = JSON.parse(texto);
    } catch {
        resultado = { error: texto || "Resposta vazia do servidor" };
    }

    if (!resposta.ok) {
        const erroResposta = new Error(
            resultado.error || resultado.message || `Erro HTTP ${resposta.status}`
        );
        erroResposta.status = resposta.status;
        if (resposta.status === 401) {
            await supabaseClient.auth.signOut();
            limparSessao();
        }
        throw erroResposta;
    }

    return resultado;
}

async function encerrarSessao() {
    const { error } = await supabaseClient.auth.signOut();
    limparSessao();
    if (error) throw error;
    window.location.reload();
}

async function iniciarAutenticacao() {
    configurarTelasAuth();
    definirEstadoAutenticado(false);
    try {
        const entrou = await garantirLogin();
        if (!entrou) { mostrarTelaAuth("home"); return false; }
        await garantirPerfil();
        definirEstadoAutenticado(true);
        return true;
    } catch (error) {
        console.error("Falha ao iniciar autenticação:", error);
        currentSession = null;
        await supabaseClient.auth.signOut().catch(() => {});
        mostrarTelaAuth("home");
        definirEstadoAutenticado(false);
        return false;
    }
}

supabaseClient.auth.onAuthStateChange((_event, session) => {
    currentSession = session;
    if (!session) definirEstadoAutenticado(false);
});
