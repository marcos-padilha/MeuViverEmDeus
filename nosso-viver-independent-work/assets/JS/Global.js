/* =========================================
   NOSSO VIVER INDEPENDENTE — AUTENTICAÇÃO
   Supabase Auth individual (projeto novo).
========================================= */

const SUPABASE_URL = "https://mfluhwlihmwkkutrnbvc.supabase.co";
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
let perfilAtual = null;
let passwordRecoveryMode = false;
let telasAuthConfiguradas = false;

function limparSessao() {
    currentSession = null;
    perfilAtual = null;
}

const authScreen = document.getElementById("auth-screen");
const authViews = {
    home: document.getElementById("auth-home-view"),
    login: document.getElementById("auth-login-form"),
    signup: document.getElementById("auth-signup-form"),
    recovery: document.getElementById("auth-recovery-form"),
    redefinePassword: document.getElementById("auth-redefine-password-form")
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

function normalizarUsername(valor) {
    return String(valor || "usuario")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9_]/g, "_")
        .replace(/_+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 24);
}

function gerarUsernameAlternativo(base, userId) {
    const sufixo = String(userId || "").replace(/-/g, "").slice(0, 6).toLowerCase() || "conta1";
    const prefixo = normalizarUsername(base).slice(0, 17) || "usuario";
    return `${prefixo}_${sufixo}`.slice(0, 24);
}

function erroUsernameDuplicado(error) {
    const mensagem = String(error?.message || "").toLowerCase();
    return mensagem.includes("profiles_username_key") ||
        mensagem.includes("duplicate key") ||
        mensagem.includes("already exists") ||
        mensagem.includes("unique constraint");
}

async function garantirPerfil() {
    // O perfil é complementar à autenticação. Ele é consultado diretamente
    // no Postgres com o JWT da sessão, sem depender da Edge Function.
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

function obterUrlRetornoAuth() {
    // Usa a própria página que está aberta (index.html ou rota equivalente),
    // evitando redirecionamentos para páginas antigas que não existem neste ZIP.
    return new URL(window.location.pathname, window.location.origin).href;
}

async function fazerLogin(email, password) {
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw error;
    currentSession = data.session;
    if (!currentSession?.access_token) throw new Error("O Supabase não retornou uma sessão válida.");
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
        options: {
            data: { display_name: nomeExibicao, username: nomeUsuario },
            emailRedirectTo: obterUrlRetornoAuth()
        }
    });
    if (error) throw error;
    currentSession = data.session;
    if (currentSession?.access_token) {
        await requisicao("profile-update", { display_name: nomeExibicao, username: nomeUsuario });
        return { signedIn: true };
    }
    return { signedIn: false };
}

async function reenviarEmailConfirmacao(email) {
    const endereco = String(email || "").trim();
    if (!endereco) {
        throw new Error("Informe o e-mail utilizado no cadastro.");
    }

    const { error } = await supabaseClient.auth.resend({
        type: "signup",
        email: endereco,
        options: { emailRedirectTo: obterUrlRetornoAuth() }
    });

    if (error) throw error;
}

async function recuperarSenha(email) {
    const redirectTo = obterUrlRetornoAuth();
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
    if (telasAuthConfiguradas) return;
    telasAuthConfiguradas = true;
    configurarPainelPerfil();
    const resendButton = document.getElementById("auth-resend-confirmation");
    const loginResendButton = document.getElementById("auth-login-resend-confirmation");
    let emailPendenteConfirmacao = "";

    loginResendButton?.addEventListener("click", async () => {
        const emailLogin = authViews.login?.querySelector('input[name="email"]')?.value || "";
        if (!emailLogin.trim()) {
            informarAuth("auth-login-form", "Digite seu e-mail para solicitar uma nova confirmação.");
            authViews.login?.querySelector('input[name="email"]')?.focus();
            return;
        }

        loginResendButton.disabled = true;
        loginResendButton.textContent = "Enviando...";
        try {
            await reenviarEmailConfirmacao(emailLogin);
            informarAuth(
                "auth-login-form",
                "Se essa conta estiver aguardando confirmação, um novo e-mail será enviado. Verifique também a caixa de spam.",
                "success"
            );
        } catch (error) {
            console.error("Erro ao reenviar confirmação:", error);
            informarAuth(
                "auth-login-form",
                error.message || "Não foi possível reenviar o e-mail. Aguarde um pouco e tente novamente."
            );
        } finally {
            loginResendButton.disabled = false;
            loginResendButton.textContent = "Reenviar e-mail de confirmação";
        }
    });

    resendButton?.addEventListener("click", async () => {
        if (!emailPendenteConfirmacao) {
            informarAuth("auth-signup-form", "Informe novamente o e-mail utilizado no cadastro.");
            return;
        }

        resendButton.disabled = true;
        resendButton.textContent = "Enviando...";
        try {
            await reenviarEmailConfirmacao(emailPendenteConfirmacao);
            informarAuth(
                "auth-signup-form",
                "Se o cadastro estiver aguardando confirmação, um novo e-mail será enviado. Verifique também a caixa de spam.",
                "success"
            );
        } catch (error) {
            console.error("Erro ao reenviar confirmação:", error);
            informarAuth(
                "auth-signup-form",
                error.message || "Não foi possível reenviar o e-mail. Aguarde um pouco e tente novamente."
            );
        } finally {
            resendButton.disabled = false;
            resendButton.textContent = "Reenviar e-mail de confirmação";
        }
    });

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
            const mensagem = /failed to fetch|networkerror|fetch failed/i.test(String(error?.message || ""))
                ? "Não foi possível alcançar o serviço de autenticação do Supabase. Verifique a URL do projeto, a conexão e se o projeto está ativo."
                : (error.message || "Não foi possível entrar. Confira seus dados e tente novamente.");
            informarAuth("auth-login-form", mensagem);
        } finally { button.disabled = false; button.textContent = "Entrar"; }
    });

    authViews.signup?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const button = form.querySelector('button[type="submit"]');
        const dados = Object.fromEntries(new FormData(form).entries());
        const resendButton = document.getElementById("auth-resend-confirmation");
        button.disabled = true; button.textContent = "Criando conta...";
        if (resendButton) resendButton.hidden = true;
        try {
            const resultado = await criarConta(dados);
            if (resultado.signedIn) {
                form.reset();
                definirEstadoAutenticado(true);
                window.dispatchEvent(new CustomEvent("nosso-viver:authenticated"));
            } else {
                emailPendenteConfirmacao = String(dados.email || "").trim();
                form.reset();
                if (resendButton) resendButton.hidden = false;
                informarAuth("auth-signup-form", "Conta criada. Confira seu e-mail para confirmar o cadastro. Se não receber, use o botão abaixo para solicitar outro envio.", "success");
            }
        } catch (error) {
            emailPendenteConfirmacao = "";
            if (resendButton) resendButton.hidden = true;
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

    authViews.redefinePassword?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const button = form.querySelector('button[type="submit"]');
        const dados = new FormData(form);
        const password = String(dados.get("password") || "");
        const confirmation = String(dados.get("password_confirmation") || "");
        if (password.length < 8) {
            informarAuth("auth-redefine-password-form", "A senha deve ter pelo menos 8 caracteres.");
            return;
        }
        if (password !== confirmation) {
            informarAuth("auth-redefine-password-form", "As senhas informadas não correspondem.");
            return;
        }
        button.disabled = true;
        button.textContent = "Salvando...";
        try {
            await redefinirSenha(password);
            form.reset();
            definirEstadoAutenticado(true);
            window.dispatchEvent(new CustomEvent("nosso-viver:authenticated"));
        } catch (error) {
            console.error("Erro ao redefinir senha:", error);
            informarAuth("auth-redefine-password-form", error.message || "Não foi possível redefinir sua senha. Solicite um novo link.");
        } finally {
            button.disabled = false;
            button.textContent = "Salvar nova senha";
        }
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
            await supabaseClient.auth.signOut({ scope: "local" }).catch(() => {});
            limparSessao();
            window.dispatchEvent(new CustomEvent("nosso-viver:unauthenticated"));
            // Descarta qualquer dado em memória da conta anterior e retorna ao fluxo de login.
            window.location.reload();
        }
        throw erroResposta;
    }

    return resultado;
}

async function encerrarSessao() {
    const { error } = await supabaseClient.auth.signOut({ scope: "local" });
    limparSessao();
    if (error) throw error;
    window.location.reload();
}

async function iniciarAutenticacao() {
    configurarTelasAuth();
    definirEstadoAutenticado(false);
    try {
        const entrou = await garantirLogin();
        if (passwordRecoveryMode) {
            definirEstadoAutenticado(false);
            mostrarTelaAuth("redefinePassword");
            return false;
        }
        if (!entrou) { mostrarTelaAuth("home"); return false; }
        definirEstadoAutenticado(true);
        garantirPerfil().catch((error) => console.warn("Sessão válida; perfil não pôde ser carregado:", error));
        return true;
    } catch (error) {
        console.error("Falha ao iniciar autenticação:", error);
        currentSession = null;
        await supabaseClient.auth.signOut({ scope: "local" }).catch(() => {});
        mostrarTelaAuth("home");
        definirEstadoAutenticado(false);
        return false;
    }
}

supabaseClient.auth.onAuthStateChange((event, session) => {
    const previousUserId = currentSession?.user?.id || null;
    const nextUserId = session?.user?.id || null;
    const hadSession = Boolean(currentSession?.access_token);
    currentSession = session || null;

    if (event === "PASSWORD_RECOVERY") {
        passwordRecoveryMode = true;
        definirEstadoAutenticado(false);
        mostrarTelaAuth("redefinePassword");
        return;
    }

    if (!session) {
        definirEstadoAutenticado(false);
        if (hadSession) {
            window.dispatchEvent(new CustomEvent("nosso-viver:unauthenticated"));
        }
        return;
    }

    if (previousUserId && nextUserId && previousUserId !== nextUserId) {
        window.location.reload();
    }
});
