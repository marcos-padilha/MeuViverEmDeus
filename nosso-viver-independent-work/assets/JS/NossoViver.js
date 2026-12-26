/* =========================================
   NOSSO VIVER EM DEUS
   Navegação da página e autenticação compartilhada.
========================================= */

let podcastCarregado = false;
let podcastCarregando = false;
let episodiosPodcast = [];
let roletaConfigurada = false;
let bibleIndex = null;
let bibleCarregada = false;
let bibleCarregando = false;
let bibleIndexPromise = null;
let bibleLivroSelecionado = 0;
let bibleCapituloSelecionado = 0;
let bibleRequisicaoAtual = 0;
let cadernosEstudo = [];
let cadernosCarregando = false;
let cadernoCriando = false;
let elementoComFocoAnterior = null;
let cadernoAtual = null;
let estudosRequisicaoAtual = 0;
let referenciasEstudo = [];
let cadernoEditandoId = null;
let estudoEditandoId = null;
let estudoSalvando = false;
let resolverDialogoTaxonomia = null;
let temasEstudoAtual = [];
let subtopicosEstudoAtual = [];
let estudoVisualizadoId = null;
let bibleReferenciasCache = new Map();
let pregações = [];
let pregaçãoEmEdicao = null;
let pregaçãoEstudosSelecionados = [];
let estudosDisponiveisPregacao = [];
let cadernosDisponiveisPregacao = [];
let carregandoPregacoes = false;
let carregandoEstudosPregacao = false;

let metadadosTemaPregacao = {descricao: "", abordagem: ""};
// Orações e reflexões
let oracoesReflexoes = [];
let oracaoReflexaoAtual = null;
let tipoOracaoReflexao = "prayer";
let oracoesReflexoesCarregando = false;
let oracaoReflexaoSalvando = false;
let versiculoDoDiaCarregando = false;
let aplicacaoConfigurada = false;
let aplicacaoInicializando = null;

const SPOTIFY_SHOW_URL = "https://open.spotify.com/show/0SIvDrNg2i4PK3937GvQEP";

function obterUrlSpotify(episodio = null) {
    const id = String(episodio?.spotify_episode_id || "").trim();
    return /^[A-Za-z0-9]{22}$/.test(id)
        ? `https://open.spotify.com/episode/${id}`
        : SPOTIFY_SHOW_URL;
}

/**
 * O elemento HTML <audio> precisa receber o arquivo de áudio do RSS
 * (enclosure/audio_url), não uma URL /embed do Spotify, que entrega HTML.
 * A reprodução continua iniciada pelo usuário através dos controles nativos.
 */
function atualizarPlayerSpotify(episodio = null) {
    const player = document.getElementById("spotify-show-player");
    const status = document.getElementById("podcast-status");
    if (!player) return false;

    if (player.dataset.audioEventsConfigured !== "true") {
        player.addEventListener("playing", () => {
            if (status) status.textContent = "";
        });

        player.addEventListener("waiting", () => {
            if (status) status.textContent = "Carregando áudio...";
        });

        player.addEventListener("error", () => {
            if (status) {
                const code = player.error?.code;
                const detail = code === 4
                    ? "O formato ou endereço do áudio não é compatível."
                    : "Não foi possível carregar o áudio deste episódio.";
                status.textContent = `${detail} Você ainda pode abrir o podcast no Spotify.`;
            }
        });

        player.dataset.audioEventsConfigured = "true";
    }

    const audioUrl = String(episodio?.audio_url || "").trim();
    let parsedUrl;

    try {
        parsedUrl = new URL(audioUrl);
    } catch {
        parsedUrl = null;
    }

    if (
        !parsedUrl ||
        !["https:", "http:"].includes(parsedUrl.protocol)
    ) {
        player.pause();
        player.removeAttribute("src");
        delete player.dataset.currentUrl;
        player.load();

        if (status) {
            status.textContent = "O feed não forneceu um arquivo de áudio direto para este episódio. Use o link para abrir o podcast no Spotify.";
        }
        return false;
    }

    if (player.dataset.currentUrl !== parsedUrl.href) {
        player.pause();
        player.src = parsedUrl.href;
        player.dataset.currentUrl = parsedUrl.href;
        player.load();
    }

    return true;
}

async function obterIndiceBiblia() {
    // Reutiliza o índice se ele já estiver carregado.
    if (Array.isArray(bibleIndex?.books)) {
        return {
            success: true,
            index: bibleIndex
        };
    }

    // Reutiliza uma consulta que já esteja em andamento.
    if (!bibleIndexPromise) {
        bibleIndexPromise = requisicao("get-bible-index")
            .then(resultado => {
                if (
                    !resultado?.success ||
                    !Array.isArray(resultado.index?.books)
                ) {
                    throw new Error(
                        "Não foi possível carregar o índice bíblico."
                    );
                }

                bibleIndex = resultado.index;

                return resultado;
            })
            .catch(error => {
                // Permite tentar novamente se a consulta falhar.
                bibleIndexPromise = null;
                throw error;
            });
    }

    return bibleIndexPromise;
}

function configurarNavegacao() {
    const sidebar = document.getElementById("viver-sidebar");
    const toggle = document.getElementById("mobile-menu-toggle");
    const backdrop = document.getElementById("mobile-sidebar-backdrop");
    const navButtons = document.querySelectorAll("[data-section]");
    const shortcuts = document.querySelectorAll("[data-go-section]");

    function fecharMenuMobile() {
        sidebar?.classList.remove("open");
        backdrop?.classList.remove("active");
        toggle?.setAttribute("aria-expanded", "false");
        toggle?.setAttribute("aria-label", "Abrir navegação");
    }

    function abrirMenuMobile() {
        sidebar?.classList.add("open");
        backdrop?.classList.add("active");
        toggle?.setAttribute("aria-expanded", "true");
        toggle?.setAttribute("aria-label", "Fechar navegação");
    }


function navegarPara(secao) {
    const destino = document.querySelector(
        `[data-section-panel="${secao}"]`
    );

    if (!destino) return;

    if (secao === "podcasts") {
        carregarEpisodioMaisRecente();
    }

    if (secao === "biblia") {
        carregarIndiceBiblia();
    }

    if (secao === "estudos") {
    carregarCadernos();
    }

    if (secao === "conexoes") {
        iniciarConexoesBiblicas();
    }

    if (secao === "oracoes") {
        mostrarPainelOracoesReflexoes("prayers-list-panel");
        carregarOracoesReflexoes();
    }

    document.querySelectorAll("[data-section-panel]").forEach((painel) => {
        const ativo = painel === destino;
        painel.hidden = !ativo;
        painel.classList.toggle("active", ativo);
    });

    document.querySelectorAll(".section-link[data-section]").forEach((botao) => {
        const ativo = botao.dataset.section === secao;
        botao.classList.toggle("active", ativo);

        if (ativo) {
            botao.setAttribute("aria-current", "page");
        } else {
            botao.removeAttribute("aria-current");
        }
    });

    fecharMenuMobile();
    window.scrollTo({ top: 0, behavior: "smooth" });
}

    navButtons.forEach((botao) => {
        botao.addEventListener("click", () => {
            navegarPara(botao.dataset.section);
        });
    });

    shortcuts.forEach((botao) => {
        botao.addEventListener("click", () => {
            navegarPara(botao.dataset.goSection);
        });
    });

        // Retornar à lista de cadernos
    document.getElementById("study-back-to-notebooks")
    ?.addEventListener("click", voltarParaCadernos);


    // Abertura do formulário
    document.getElementById("study-create-notebook-button")
        ?.addEventListener("click", abrirModalCaderno);

    document.getElementById("study-create-first-notebook-button")
        ?.addEventListener("click", abrirModalCaderno);


    // Fechamento do formulário
    document.getElementById("study-notebook-cancel")
        ?.addEventListener("click", fecharModalCaderno);

    document.getElementById("study-notebook-modal-close")
        ?.addEventListener("click", fecharModalCaderno);


    // Envio do formulário
    document.getElementById("study-notebook-form")
        ?.addEventListener("submit", salvarCadernoEstudo);


    // Fechar ao clicar fora do conteúdo do modal
    document.getElementById("study-notebook-modal")
        ?.addEventListener("click", (evento) => {
            if (evento.target.id === "study-notebook-modal") {
                fecharModalCaderno();
            }
        });

    toggle?.addEventListener("click", () => {
    const aberto = sidebar?.classList.contains("open");
        if (aberto) fecharMenuMobile();
        else abrirMenuMobile();
    });

    backdrop?.addEventListener("click", fecharMenuMobile);


// Abertura do formulário de estudo
document.getElementById("study-create-note-button")
    ?.addEventListener("click", abrirModalEstudo);

document.getElementById("study-create-first-note-button")
    ?.addEventListener("click", abrirModalEstudo);

// Fechamento do formulário de estudo
document.getElementById("study-note-cancel")
    ?.addEventListener("click", fecharModalEstudo);

document.getElementById("study-note-modal-close")
    ?.addEventListener("click", fecharModalEstudo);

// Os eventos de salvamento são delegados no document e registrados fora
// da inicialização autenticada. Assim, o botão permanece funcional mesmo
// quando o formulário é aberto depois do login ou re-renderizado.
configurarDialogoTaxonomia();
document.getElementById("study-note-topic")?.addEventListener("change", () => {
    carregarSubtopicosEstudo(document.getElementById("study-note-topic").value);
    const index = temasEstudoAtual.findIndex(item => item.id === document.getElementById("study-note-topic").value);
    const up = document.getElementById("study-topic-up");
    const down = document.getElementById("study-topic-down");
    if (up) up.disabled = index <= 0;
    if (down) down.disabled = index < 0 || index >= temasEstudoAtual.length - 1;
});
document.getElementById("study-note-subtopic")?.addEventListener("change", () => {
    const index = subtopicosEstudoAtual.findIndex(item => item.id === document.getElementById("study-note-subtopic").value);
    const up = document.getElementById("study-subtopic-up");
    const down = document.getElementById("study-subtopic-down");
    if (up) up.disabled = index <= 0;
    if (down) down.disabled = index < 0 || index >= subtopicosEstudoAtual.length - 1;
});
document.getElementById("study-topic-create")?.addEventListener("click", criarTemaEstudo);
document.getElementById("study-topic-rename")?.addEventListener("click", renomearTemaEstudo);
document.getElementById("study-topic-delete")?.addEventListener("click", excluirTemaEstudo);
document.getElementById("study-topic-up")?.addEventListener("click", () => moverTemaEstudo(-1));
document.getElementById("study-topic-down")?.addEventListener("click", () => moverTemaEstudo(1));
document.getElementById("study-subtopic-create")?.addEventListener("click", criarSubtopicoEstudo);
document.getElementById("study-subtopic-rename")?.addEventListener("click", renomearSubtopicoEstudo);
document.getElementById("study-subtopic-delete")?.addEventListener("click", excluirSubtopicoEstudo);
document.getElementById("study-subtopic-up")?.addEventListener("click", () => moverSubtopicoEstudo(-1));
document.getElementById("study-subtopic-down")?.addEventListener("click", () => moverSubtopicoEstudo(1));

// Fechar ao clicar fora do modal
document.getElementById("study-note-modal")
    ?.addEventListener("click", evento => {
        if (evento.target.id === "study-note-modal") {
            fecharModalEstudo();
        }
    });

    // Registra os listeners uma única vez e prepara a primeira referência.
    configurarReferenciasEstudo();

    document.addEventListener("keydown", (evento) => {
        if (evento.key === "Escape") fecharMenuMobile();
    });

    window.addEventListener("resize", () => {
        if (window.innerWidth > 767) fecharMenuMobile();
    });

        // Orações e reflexões
    document.getElementById("prayer-new-button")
        ?.addEventListener("click", () => abrirFormularioOracaoReflexao("prayer"));

    document.getElementById("reflection-new-button")
        ?.addEventListener("click", () => abrirFormularioOracaoReflexao("reflection"));

    document.getElementById("prayers-form-back")
        ?.addEventListener("click", voltarParaListaOracoesReflexoes);

    document.getElementById("prayers-cancel")
        ?.addEventListener("click", voltarParaListaOracoesReflexoes);

    document.getElementById("prayers-view-back")
        ?.addEventListener("click", voltarParaListaOracoesReflexoes);



    document.getElementById("prayers-form")
        ?.addEventListener("submit", salvarOracaoReflexao);



    document.getElementById("prayers-search")
        ?.addEventListener("input", renderizarListaOracoesReflexoes);

    document.getElementById("prayers-filter")
        ?.addEventListener("change", renderizarListaOracoesReflexoes);
}

async function salvarOracaoReflexao(evento) {
    evento.preventDefault();

    if (oracaoReflexaoSalvando) return;

    const status = document.getElementById("prayers-form-status");
    const botaoSalvar = document.getElementById("prayers-save");

    const id = document.getElementById("prayers-id").value;

    const entry = {
        type: document.getElementById("prayers-type").value,
        title: document.getElementById("prayers-title").value.trim(),
        content: document.getElementById("prayers-content").value.trim(),
        entry_date: document.getElementById("prayers-date").value,
        category: document.getElementById("prayers-category").value.trim(),
        bible_reference: document.getElementById("prayers-reference").value.trim(),
        additional_notes: document.getElementById("prayers-notes").value.trim()
    };

    if (!entry.content) {
        status.textContent = "Escreva o conteúdo antes de salvar.";
        status.hidden = false;
        return;
    }

    oracaoReflexaoSalvando = true;

    if (botaoSalvar) {
        botaoSalvar.disabled = true;
        botaoSalvar.textContent = "Salvando...";
    }

    if (status) {
        status.hidden = true;
        status.textContent = "";
    }

    try {
        const resultado = await requisicao(
            id ? "prayer-reflection-update" : "prayer-reflection-create",
            {
                ...(id ? { id } : {}),
                entry
            }
        );

        if (!resultado?.success) {
            throw new Error(
                resultado?.error || "Não foi possível salvar o registro."
            );
        }

        oracaoReflexaoAtual = null;

        document.getElementById("prayers-form").reset();

        document.getElementById("prayers-id").value = "";

        await carregarOracoesReflexoes();

        mostrarPainelOracoesReflexoes("prayers-list-panel");

    } catch (error) {
        console.error("Erro ao salvar oração/reflexão:", error);

        status.textContent =
            error.message || "Não foi possível salvar o registro.";

        status.hidden = false;

    } finally {
        oracaoReflexaoSalvando = false;

        if (botaoSalvar) {
            botaoSalvar.disabled = false;
            botaoSalvar.textContent = "Salvar";
        }
    }
}

async function carregarOracoesReflexoes() {
    const status = document.getElementById("prayers-status");
    const lista = document.getElementById("prayers-list");
    const vazio = document.getElementById("prayers-empty");

    if (!lista || oracoesReflexoesCarregando) return;

    oracoesReflexoesCarregando = true;

    if (status) {
        status.hidden = false;
        status.textContent = "Carregando nossos registros...";
    }

    try {
        const resultado = await requisicao("prayer-reflection-list");

        if (!resultado?.success || !Array.isArray(resultado.entries)) {
            throw new Error(
                resultado?.error || "Não foi possível carregar os registros."
            );
        }

        oracoesReflexoes = resultado.entries.map(registro => ({
            ...registro,
            type: registro.entry_type,
            additional_notes: registro.observations
        }));

        renderizarListaOracoesReflexoes();

    } catch (error) {
        console.error("Erro ao carregar orações e reflexões:", error);

        if (status) {
            status.textContent =
                error.message || "Não foi possível carregar os registros.";
        }
    } finally {
        oracoesReflexoesCarregando = false;
    }

    if (status && !status.textContent.includes("Não foi possível")) {
        status.hidden = true;
    }
}

function mostrarPainelOracoesReflexoes(painelAtivo) {
    const paineis = [
        "prayers-list-panel",
        "prayers-form-panel",
        "prayers-view-panel"
    ];

    paineis.forEach((id) => {
        const painel = document.getElementById(id);

        if (painel) {
            painel.hidden = id !== painelAtivo;
        }
    });
}


function abrirFormularioOracaoReflexao(tipo) {
    const formulario = document.getElementById("prayers-form");

    if (!formulario) return;

    tipoOracaoReflexao = tipo;
    oracaoReflexaoAtual = null;

    formulario.reset();

    document.getElementById("prayers-id").value = "";
    document.getElementById("prayers-type").value = tipo;

    const titulo = document.getElementById("prayers-form-title");
    const campoReferencia = document.getElementById("prayers-reference-field");
    const campoObservacoes = document.getElementById("prayers-notes-field");
    const status = document.getElementById("prayers-form-status");

    if (titulo) {
        titulo.textContent = tipo === "prayer"
            ? "Registrar oração"
            : "Registrar reflexão";
    }

    // Referência bíblica somente para reflexões.
    if (campoReferencia) {
        campoReferencia.hidden = tipo !== "reflection";
    }

    // Observações adicionais somente para orações.
    if (campoObservacoes) {
        campoObservacoes.hidden = tipo !== "prayer";
    }

    // Preenche a data atual.
    const data = document.getElementById("prayers-date");

    if (data) {
        const hoje = new Date();
        const ano = hoje.getFullYear();
        const mes = String(hoje.getMonth() + 1).padStart(2, "0");
        const dia = String(hoje.getDate()).padStart(2, "0");

        data.value = `${ano}-${mes}-${dia}`;
    }

    if (status) {
        status.textContent = "";
    }

    mostrarPainelOracoesReflexoes("prayers-form-panel");
}


function voltarParaListaOracoesReflexoes() {
    oracaoReflexaoAtual = null;

    mostrarPainelOracoesReflexoes("prayers-list-panel");

    renderizarListaOracoesReflexoes();
}


function renderizarListaOracoesReflexoes() {
    const lista = document.getElementById("prayers-list");
    const vazio = document.getElementById("prayers-empty");
    const pesquisa = document.getElementById("prayers-search");
    const filtro = document.getElementById("prayers-filter");

    if (!lista || !vazio) return;

    const termo = pesquisa?.value.trim().toLowerCase() || "";
    const tipoFiltro = filtro?.value || "all";

    const registrosFiltrados = oracoesReflexoes.filter(registro => {
        const correspondeTipo =
            tipoFiltro === "all" || registro.type === tipoFiltro;

        const texto = [
            registro.title,
            registro.content,
            registro.category,
            registro.bible_reference
        ].filter(Boolean).join(" ").toLowerCase();

        return correspondeTipo && texto.includes(termo);
    });

    lista.replaceChildren();

    vazio.hidden = registrosFiltrados.length > 0;

    registrosFiltrados.forEach(registro => {
        const card = document.createElement("article");
        card.className = "prayer-reflection-card";

        const tipo = document.createElement("span");
        tipo.className = "prayer-reflection-type";
        tipo.textContent = registro.type === "prayer"
            ? "Oração"
            : "Reflexão";

        const titulo = document.createElement("h3");
        titulo.textContent = registro.title ||
            (registro.type === "prayer" ? "Oração" : "Reflexão");

        const conteudo = document.createElement("p");
        conteudo.textContent = registro.content;

        const data = document.createElement("small");
        data.textContent = registro.entry_date
            ? new Date(`${registro.entry_date}T00:00:00`)
                .toLocaleDateString("pt-BR")
            : "";

        const acoes = document.createElement("div");
        acoes.className = "prayer-reflection-actions";

        const botaoVisualizar = document.createElement("button");
        botaoVisualizar.type = "button";
        botaoVisualizar.textContent = "Visualizar";
        botaoVisualizar.addEventListener("click", () => {
            visualizarOracaoReflexao(registro.id);
        });

        const botaoEditar = document.createElement("button");
        botaoEditar.type = "button";
        botaoEditar.textContent = "Editar";
        botaoEditar.addEventListener("click", () => {
            editarOracaoReflexao(registro.id);
        });

        const botaoExcluir = document.createElement("button");
        botaoExcluir.type = "button";
        botaoExcluir.textContent = "Excluir";
        botaoExcluir.addEventListener("click", () => {
            excluirOracaoReflexao(registro.id);
        });

        acoes.append(
            botaoVisualizar,
            botaoEditar,
            botaoExcluir
        );

        card.append(tipo, titulo, conteudo, data, acoes);
        lista.appendChild(card);
    });
}

function visualizarOracaoReflexao(id) {
    const registro = oracoesReflexoes.find(item => item.id === id);

    if (!registro) return;

    oracaoReflexaoAtual = registro;

    document.getElementById("prayers-view-type").textContent =
        registro.type === "prayer" ? "Oração" : "Reflexão";

    document.getElementById("prayers-view-title").textContent =
        registro.title || (registro.type === "prayer" ? "Oração" : "Reflexão");

    document.getElementById("prayers-view-date").textContent =
        registro.entry_date
            ? new Date(`${registro.entry_date}T00:00:00`)
                .toLocaleDateString("pt-BR")
            : "";

    document.getElementById("prayers-view-category").textContent =
        registro.category || "";

    document.getElementById("prayers-view-reference").textContent =
        registro.bible_reference || "";

    document.getElementById("prayers-view-content").textContent =
        registro.content || "";

    const secaoObservacoes =
        document.getElementById("prayers-view-notes-section");

    const observacoes =
        document.getElementById("prayers-view-notes");

    if (observacoes) {
        observacoes.textContent = registro.additional_notes || "";
    }

    if (secaoObservacoes) {
        secaoObservacoes.hidden = !registro.additional_notes;
    }

    mostrarPainelOracoesReflexoes("prayers-view-panel");
}

function editarOracaoReflexao(id) {
    const registro = oracoesReflexoes.find(item => item.id === id);

    if (!registro) return;

    abrirFormularioOracaoReflexao(registro.type);

    oracaoReflexaoAtual = registro;

    document.getElementById("prayers-id").value = registro.id;
    document.getElementById("prayers-type").value = registro.type;
    document.getElementById("prayers-title").value = registro.title || "";
    document.getElementById("prayers-content").value = registro.content || "";
    document.getElementById("prayers-date").value = registro.entry_date || "";
    document.getElementById("prayers-category").value = registro.category || "";
    document.getElementById("prayers-reference").value =
        registro.bible_reference || "";
    document.getElementById("prayers-notes").value =
        registro.additional_notes || "";

    document.getElementById("prayers-form-title").textContent =
        registro.type === "prayer"
            ? "Editar oração"
            : "Editar reflexão";
}


async function excluirOracaoReflexao(id) {
    const registro = oracoesReflexoes.find(item => item.id === id);

    if (!registro) return;

    const confirmou = window.confirm(
        `Deseja realmente excluir este registro? Esta ação não poderá ser desfeita.`
    );

    if (!confirmou) return;

    try {
        const resultado = await requisicao(
            "prayer-reflection-delete",
            { id }
        );

        if (!resultado?.success) {
            throw new Error(
                resultado?.error || "Não foi possível excluir o registro."
            );
        }

        await carregarOracoesReflexoes();

    } catch (error) {
        console.error("Erro ao excluir registro:", error);
        alert(error.message || "Não foi possível excluir o registro.");
    }
}

async function carregarCadernos() {
    const status = document.getElementById("study-notebooks-status");
    const vazio = document.getElementById("study-notebooks-empty");
    const grid = document.getElementById("study-notebooks-grid");

    if (!status || !vazio || !grid) return;
    if (cadernosCarregando) return;

    voltarParaCadernos();

    cadernosCarregando = true;

    status.hidden = false;
    status.textContent = "Carregando nossos cadernos...";
    vazio.hidden = true;
    grid.replaceChildren();
    // Durante o carregamento
    status.hidden = false;
    vazio.hidden = true;
    grid.hidden = true;

    try {
        const resultado = await requisicao("study-list-notebooks");

        if (!resultado?.success || !Array.isArray(resultado.notebooks)) {
            throw new Error(
                resultado?.error || "Não foi possível carregar os cadernos."
            );
        }

        cadernosEstudo = resultado.notebooks;

        status.hidden = true;

        if (cadernosEstudo.length === 0) {
            vazio.hidden = false;
            return;
        }

        vazio.hidden = true;

        cadernosEstudo.forEach(caderno => {
            const card = document.createElement("article");
            card.className = "study-notebook-card";
            card.setAttribute("role", "button");
            card.setAttribute("tabindex", "0");
            card.setAttribute(
                "aria-label",
                `Abrir caderno ${caderno.title}`
            );

            const icone = document.createElement("span");
            icone.className = "study-notebook-card-icon";
            icone.setAttribute("aria-hidden", "true");
            icone.textContent = "▤";

            const titulo = document.createElement("h2");
            titulo.className = "study-notebook-card-title";
            titulo.textContent = caderno.title;

            const descricao = document.createElement("p");
            descricao.className = "study-notebook-card-description";
            descricao.textContent =
                caderno.description || "Um espaço para reunir nossos estudos.";

            const conteudo = document.createElement("div");
            conteudo.className = "study-notebook-card-content";
            conteudo.append(icone, titulo, descricao);

            card.appendChild(conteudo);

            const acoes = document.createElement("div");
            acoes.className = "study-card-actions";

            const editar = document.createElement("button");
            editar.type = "button";
            editar.className = "study-action-button study-action-edit";
            editar.textContent = "Editar";
            editar.addEventListener("click", evento => {
                evento.stopPropagation();
                abrirEdicaoCaderno(caderno.id);
            });

            const excluir = document.createElement("button");
            excluir.type = "button";
            excluir.className = "study-action-button study-action-delete";
            excluir.textContent = "Excluir";
            excluir.addEventListener("click", async evento => {
                evento.stopPropagation();
                await excluirCaderno(caderno.id);
            });

            const moverAcima = document.createElement("button");
            moverAcima.type = "button";
            moverAcima.className = "study-action-button";
            moverAcima.textContent = "↑";
            moverAcima.setAttribute("aria-label", `Mover ${caderno.title} para cima`);
            moverAcima.disabled = cadernosEstudo.indexOf(caderno) === 0;
            moverAcima.addEventListener("click", evento => { evento.stopPropagation(); moverCaderno(caderno.id, -1); });

            const moverAbaixo = document.createElement("button");
            moverAbaixo.type = "button";
            moverAbaixo.className = "study-action-button";
            moverAbaixo.textContent = "↓";
            moverAbaixo.setAttribute("aria-label", `Mover ${caderno.title} para baixo`);
            moverAbaixo.disabled = cadernosEstudo.indexOf(caderno) === cadernosEstudo.length - 1;
            moverAbaixo.addEventListener("click", evento => { evento.stopPropagation(); moverCaderno(caderno.id, 1); });

            acoes.append(editar, excluir, moverAcima, moverAbaixo);
            card.appendChild(acoes);

            card.addEventListener("click", () => {
                abrirCaderno(caderno.id);
            });

            card.addEventListener("keydown", evento => {
                if (evento.key === "Enter" || evento.key === " ") {
                    evento.preventDefault();
                    abrirCaderno(caderno.id);
                }
            });

            grid.appendChild(card);
        });

        const existemCadernos = grid.children.length > 0;
        vazio.hidden = existemCadernos;
        grid.hidden = !existemCadernos;
        status.hidden = true;

    } catch (error) {
        console.error("Erro ao carregar cadernos:", error);

        status.hidden = false;
        status.textContent =
            error.message || "Não foi possível carregar nossos cadernos.";

    } finally {
        cadernosCarregando = false;
    }
}


async function moverCaderno(cadernoId, direcao) {
    const indice = cadernosEstudo.findIndex(item => item.id === cadernoId);
    const destino = indice + direcao;
    if (indice < 0 || destino < 0 || destino >= cadernosEstudo.length) return;
    const itens = [...cadernosEstudo];
    [itens[indice], itens[destino]] = [itens[destino], itens[indice]];
    try {
        const resultado = await requisicao("study-reorder-notebooks", { items: itens.map((item, index) => ({ id: item.id, sort_order: index })) });
        if (!resultado?.success) throw new Error(resultado?.error || "Não foi possível reordenar os cadernos.");
        await carregarCadernos();
    } catch (error) { alert(error.message || "Não foi possível reordenar os cadernos."); }
}


function voltarParaCadernos() {
    cadernoAtual = null;
    estudosRequisicaoAtual++;

    const cabecalho = document.querySelector("#section-estudos .studies-heading");
    const status = document.getElementById("study-notebooks-status");
    const vazio = document.getElementById("study-notebooks-empty");
    const grid = document.getElementById("study-notebooks-grid");
    const detalhe = document.getElementById("study-notebook-detail");

    if (cabecalho) cabecalho.hidden = false;
    if (status) status.hidden = true;
    if (vazio) vazio.hidden = true;
    if (grid) grid.hidden = false;
    if (detalhe) detalhe.hidden = true;
}


async function abrirCaderno(cadernoId) {
    const caderno = cadernosEstudo.find(
        item => item.id === cadernoId
    );

    if (!caderno) return;

    cadernoAtual = caderno;

    const cabecalho = document.querySelector("#section-estudos .studies-heading");
    const statusCadernos = document.getElementById("study-notebooks-status");
    const vazioCadernos = document.getElementById("study-notebooks-empty");
    const grid = document.getElementById("study-notebooks-grid");
    const detalhe = document.getElementById("study-notebook-detail");

    if (!detalhe) return;

    if (cabecalho) cabecalho.hidden = true;
    if (statusCadernos) statusCadernos.hidden = true;
    if (vazioCadernos) vazioCadernos.hidden = true;
    if (grid) grid.hidden = true;

    document.getElementById("study-detail-title").textContent =
        caderno.title;

    document.getElementById("study-detail-description").textContent =
        caderno.description || "Um espaço para reunir nossos estudos.";

    let acoesCaderno = document.getElementById("study-notebook-detail-actions");
    if (!acoesCaderno) {
        acoesCaderno = document.createElement("div");
        acoesCaderno.id = "study-notebook-detail-actions";
        acoesCaderno.className = "study-card-actions study-detail-actions";
        document.getElementById("study-detail-description")?.after(acoesCaderno);
    }
    acoesCaderno.replaceChildren();

    const editarCaderno = document.createElement("button");
    editarCaderno.type = "button";
    editarCaderno.className = "study-action-button study-action-edit";
    editarCaderno.textContent = "Editar caderno";
    editarCaderno.addEventListener("click", () => abrirEdicaoCaderno(caderno.id));

    const excluirCadernoBtn = document.createElement("button");
    excluirCadernoBtn.type = "button";
    excluirCadernoBtn.className = "study-action-button study-action-delete";
    excluirCadernoBtn.textContent = "Excluir caderno";
    excluirCadernoBtn.addEventListener("click", () => excluirCaderno(caderno.id));

    acoesCaderno.append(editarCaderno, excluirCadernoBtn);
    detalhe.hidden = false;

    await carregarEstudosCaderno(caderno.id);
}


async function carregarEstudosCaderno(cadernoId) {
    const status = document.getElementById("study-notes-status");
    const vazio = document.getElementById("study-notes-empty");
    const lista = document.getElementById("study-notes-list");

    if (!status || !vazio || !lista) return;

    const requisicaoId = ++estudosRequisicaoAtual;

    status.hidden = false;
    status.textContent = "Carregando nossos estudos...";

    vazio.hidden = true;
    lista.replaceChildren();

    try {
        const resultado = await requisicao("study-list-notebook-notes", {
            notebook_id: cadernoId
        });

        // Impede que uma resposta antiga sobrescreva outro caderno aberto.
        if (
            requisicaoId !== estudosRequisicaoAtual ||
            cadernoAtual?.id !== cadernoId
        ) {
            return;
        }

        if (!resultado?.success || !Array.isArray(resultado.notes)) {
            throw new Error(
                resultado?.error || "Não foi possível carregar os estudos."
            );
        }

        status.hidden = true;

        if (resultado.notes.length === 0) {
            vazio.hidden = false;
            return;
        }

        vazio.hidden = true;

        resultado.notes.forEach(estudo => {
            if (!estudo) return;

            const card = document.createElement("article");
            card.className = "study-note-card";
            card.dataset.studyId = estudo.id;
            card.tabIndex = 0;
            card.setAttribute("role", "button");

            card.setAttribute(
                "aria-label",
                `Abrir estudo: ${estudo.title || "Estudo sem título"}`
            );

            card.addEventListener("click", () => abrirEstudo(estudo.id));

            card.addEventListener("keydown", evento => {
                if (evento.key === "Enter" || evento.key === " ") {
                    evento.preventDefault();
                    abrirEstudo(estudo.id);
                }
            });

            const titulo = document.createElement("h3");
            titulo.className = "study-note-card-title";
            titulo.textContent = estudo.title || "Estudo sem título";

            const tipo = document.createElement("span");
            tipo.className = "study-note-card-type";
            tipo.textContent = estudo.bible_reference || "Estudo bíblico";

            const data = document.createElement("p");
            data.className = "study-note-card-date";

            if (estudo.updated_at) {
                const dataAtualizacao = new Date(estudo.updated_at);

                data.textContent = Number.isNaN(dataAtualizacao.getTime())
                    ? ""
                    : `Última atualização: ${dataAtualizacao.toLocaleDateString("pt-BR")}`;
            }

            const conteudo = document.createElement("div");
            conteudo.className = "study-note-card-content";
            conteudo.append(titulo, tipo, data);

            card.appendChild(conteudo);

            const acoes = document.createElement("div");
            acoes.className = "study-card-actions";

            const editar = document.createElement("button");
            editar.type = "button";
            editar.className = "study-action-button study-action-edit";
            editar.textContent = "Editar";
            editar.addEventListener("click", evento => {
                evento.stopPropagation();
                abrirEdicaoEstudo(estudo.id);
            });

            const excluir = document.createElement("button");
            excluir.type = "button";
            excluir.className = "study-action-button study-action-delete";
            excluir.textContent = "Excluir";
            excluir.addEventListener("click", async evento => {
                evento.stopPropagation();
                await excluirEstudo(estudo.id);
            });

            acoes.append(editar, excluir);
            card.appendChild(acoes);
            lista.appendChild(card);
        });

        if (!lista.children.length) {
            vazio.hidden = false;
        }

    } catch (error) {
        if (
            requisicaoId !== estudosRequisicaoAtual ||
            cadernoAtual?.id !== cadernoId
        ) {
            return;
        }

        console.error("Erro ao carregar estudos:", error);

        status.hidden = false;
        status.textContent =
            error.message || "Não foi possível carregar os estudos.";
    }
}


function obterModalLeituraEstudo() {
    let modal = document.getElementById("study-view-modal");

    if (modal) return modal;

    modal = document.createElement("dialog");
    modal.id = "study-view-modal";
    modal.className = "study-view-modal";

    const painel = document.createElement("div");
    painel.className = "study-view-panel";

    const cabecalho = document.createElement("header");
    cabecalho.className = "study-view-header";

    const identificacao = document.createElement("div");

    const eyebrow = document.createElement("span");
    eyebrow.className = "study-view-eyebrow";
    eyebrow.textContent = "NOSSA CAMINHADA";

    const titulo = document.createElement("h2");
    titulo.id = "study-view-title";

    const tipo = document.createElement("span");
    tipo.id = "study-view-type";
    tipo.className = "study-note-card-type";

    identificacao.append(eyebrow, titulo, tipo);

    const fechar = document.createElement("button");
    fechar.type = "button";
    fechar.className = "study-view-close";
    fechar.setAttribute("aria-label", "Fechar estudo");
    fechar.textContent = "×";

    fechar.addEventListener("click", () => modal.close());

    cabecalho.append(identificacao, fechar);

    const acoes = document.createElement("div");
    acoes.className = "study-card-actions study-view-actions";

    const editarEstudoBtn = document.createElement("button");
    editarEstudoBtn.type = "button";
    editarEstudoBtn.className = "study-action-button study-action-edit";
    editarEstudoBtn.textContent = "Editar estudo";
    editarEstudoBtn.addEventListener("click", () => {
        if (estudoVisualizadoId) abrirEdicaoEstudo(estudoVisualizadoId);
    });

    const excluirEstudoBtn = document.createElement("button");
    excluirEstudoBtn.type = "button";
    excluirEstudoBtn.className = "study-action-button study-action-delete";
    excluirEstudoBtn.textContent = "Excluir estudo";
    excluirEstudoBtn.addEventListener("click", () => {
        if (estudoVisualizadoId) excluirEstudo(estudoVisualizadoId);
    });

    acoes.append(editarEstudoBtn, excluirEstudoBtn);

    const status = document.createElement("p");
    status.id = "study-view-status";
    status.className = "study-view-status";
    status.hidden = true;

    const referencias = document.createElement("section");
    referencias.id = "study-view-references";
    referencias.className = "study-view-references";

    const conteudo = document.createElement("div");
    conteudo.id = "study-view-content";
    conteudo.className = "study-view-content";

    painel.append(
        cabecalho,
        acoes,
        status,
        referencias,
        conteudo
    );

    modal.appendChild(painel);

    modal.addEventListener("click", evento => {
        if (evento.target === modal) {
            modal.close();
        }
    });

    document.body.appendChild(modal);

    return modal;
}


async function abrirEstudo(estudoId) {
    if (!estudoId) return;

    const modal = obterModalLeituraEstudo();
    estudoVisualizadoId = estudoId;

    const titulo = modal.querySelector("#study-view-title");
    const tipo = modal.querySelector("#study-view-type");
    const referencias = modal.querySelector("#study-view-references");
    const conteudo = modal.querySelector("#study-view-content");
    const status = modal.querySelector("#study-view-status");

    titulo.textContent = "Carregando estudo...";
    tipo.textContent = "";

    referencias.replaceChildren();
    conteudo.replaceChildren();

    status.hidden = true;

    modal.showModal();

    try {
        const resultado = await requisicao(
            "study-get-note",
            { id: estudoId }
        );

        if (!resultado?.success || !resultado.note) {
            throw new Error(
                resultado?.error || "Não foi possível abrir este estudo."
            );
        }

        const estudo = resultado.note;

        titulo.textContent = estudo.title || "Estudo sem título";

        tipo.textContent = estudo.bible_reference
            ? `Referência principal: ${estudo.bible_reference}`
            : "Estudo bíblico";

        // REFERÊNCIAS BÍBLICAS
        if (Array.isArray(resultado.references) &&
            resultado.references.length) {

            const tituloReferencias = document.createElement("h3");
            tituloReferencias.textContent = "Referências bíblicas";

            referencias.appendChild(tituloReferencias);

            const lista = document.createElement("ul");
            lista.className = "study-view-reference-list";

            resultado.references.forEach(ref => {
                const item = document.createElement("li");

                item.textContent = ref.bible_reference || `${ref.book || ""} ${ref.chapter || ""}:${ref.start_verse || ""}`;

                lista.appendChild(item);
            });

            referencias.appendChild(lista);
        }

        // O conteúdo completo agora é armazenado em study_notes.content.
        const textoConteudo = document.createElement("div");
        textoConteudo.className = "study-view-rich-text";
        textoConteudo.innerHTML = limparHtmlEstudo(estudo.content || "");
        if (textoConteudo.textContent.trim()) conteudo.appendChild(textoConteudo);

        if (!conteudo.children.length &&
            !referencias.children.length) {

            const vazio = document.createElement("p");
            vazio.className = "study-view-empty";
            vazio.textContent =
                "Este estudo ainda não possui anotações.";

            conteudo.appendChild(vazio);
        }

    } catch (error) {
        console.error("Erro ao abrir estudo:", error);

        status.textContent =
            error.message || "Não foi possível abrir este estudo.";

        status.hidden = false;
    }
}


function abrirModalCaderno() {
    const modal = document.getElementById("study-notebook-modal");
    const formulario = document.getElementById("study-notebook-form");
    const titulo = document.getElementById("study-notebook-title");
    const status = document.getElementById("study-notebook-form-status");

    if (!modal || !formulario || modal.open) return;

    elementoComFocoAnterior = document.activeElement;

    formulario.reset();
    cadernoEditandoId = null;
    const botaoSalvar = document.getElementById("study-notebook-submit");
    if (botaoSalvar) botaoSalvar.textContent = "Criar caderno";

    if (status) {
        status.hidden = true;
        status.textContent = "";
    }

    modal.showModal();

    requestAnimationFrame(() => {
        titulo?.focus();
    });
}


function fecharModalCaderno() {
    const modal = document.getElementById("study-notebook-modal");

    if (!modal?.open || cadernoCriando) return;

    modal.close();

    elementoComFocoAnterior?.focus();
    elementoComFocoAnterior = null;
}


async function salvarCadernoEstudo(evento) {
    evento.preventDefault();

    if (cadernoCriando) return;

    const formulario = document.getElementById("study-notebook-form");
    const campoTitulo = document.getElementById("study-notebook-title");
    const campoDescricao = document.getElementById("study-notebook-description");
    const status = document.getElementById("study-notebook-form-status");
    const botaoSalvar = document.getElementById("study-notebook-submit");
    const botaoCancelar = document.getElementById("study-notebook-cancel");
    const botaoFechar = document.getElementById("study-notebook-modal-close");

    if (!formulario || !campoTitulo || !status || !botaoSalvar) return;

    const titulo = campoTitulo.value.trim();
    const descricao = campoDescricao?.value.trim() || "";

    status.hidden = true;
    status.textContent = "";

    if (!titulo) {
        status.textContent = "Informe o nome do caderno.";
        status.hidden = false;
        campoTitulo.focus();
        return;
    }

    cadernoCriando = true;

    botaoSalvar.disabled = true;

    if (botaoCancelar) botaoCancelar.disabled = true;
    if (botaoFechar) botaoFechar.disabled = true;

    botaoSalvar.textContent = "Criando...";

    try {
        const resultado = await requisicao(
            cadernoEditandoId ? "study-update-notebook" : "study-create-notebook",
            {
                ...(cadernoEditandoId ? { id: cadernoEditandoId } : {}),
                title: titulo,
                description: descricao
            }
        );

        if (!resultado?.success) {
            throw new Error(
                resultado?.error || "Não foi possível criar o caderno."
            );
        }

        const modal = document.getElementById("study-notebook-modal");

        modal?.close();

        formulario.reset();

        elementoComFocoAnterior?.focus();
        elementoComFocoAnterior = null;

        const estavaAberto = cadernoAtual?.id === cadernoEditandoId;
        cadernoEditandoId = null;
        await carregarCadernos();
        if (estavaAberto) abrirCaderno(resultado.notebook.id);

    } catch (error) {
        console.error("Erro ao criar caderno:", error);

        status.textContent =
            error.message || "Não foi possível criar o caderno.";

        status.hidden = false;

    } finally {
        cadernoCriando = false;

        botaoSalvar.disabled = false;
        botaoSalvar.textContent = cadernoEditandoId ? "Salvar alterações" : "Criar caderno";

        if (botaoCancelar) botaoCancelar.disabled = false;
        if (botaoFechar) botaoFechar.disabled = false;
    }
}

async function abrirModalEstudo() {
    const modal = document.getElementById("study-note-modal");
    const formulario = document.getElementById("study-note-form");
    const status = document.getElementById("study-note-form-status");

    if (!modal || !formulario || !status || modal.open) return;

    elementoComFocoAnterior = document.activeElement;
    estudoEditandoId = null;
    document.getElementById("study-note-modal-title").textContent = "Novo estudo";
    document.getElementById("study-note-submit").textContent = "Salvar estudo";

    formulario.reset();

    document.querySelectorAll(".study-rich-editor").forEach(editor => {
        editor.innerHTML = "";
    });

    status.hidden = false;
    status.textContent = "Preparando as referências bíblicas...";

    const tipoPassagem = document.querySelector(
        'input[name="study_type"][value="passage"]'
    );

    if (tipoPassagem) tipoPassagem.checked = true;

    referenciasEstudo = [criarReferenciaVazia()];
    renderizarSelecaoCadernosEstudo();

    // Abre o modal imediatamente; taxonomia e índice carregam sob demanda.
    modal.showModal();
    await carregarTemasEstudo(cadernoAtual?.id || null);

    const indiceDisponivel = await carregarIndiceBiblia();

    if (!indiceDisponivel || !bibleIndex?.books?.length) {
        status.hidden = false;
        status.textContent =
            "Não foi possível carregar as referências bíblicas. Feche este formulário e tente novamente.";
        return;
    }

    renderizarReferenciasEstudo();

    status.hidden = true;
    status.textContent = "";

    requestAnimationFrame(() => {
        document.getElementById("study-note-title")?.focus();
    });
}


function fecharModalEstudo() {
    const modal = document.getElementById("study-note-modal");
    const botaoSalvar = document.getElementById("study-note-submit");

    if (!modal?.open || botaoSalvar?.disabled) return;

    modal.close();
    estudoEditandoId = null;
    document.getElementById("study-note-modal-title").textContent = "Novo estudo";
    if (botaoSalvar) botaoSalvar.textContent = "Salvar estudo";

    elementoComFocoAnterior?.focus();
    elementoComFocoAnterior = null;
}


function renderizarSelecaoCadernosEstudo() {
    const container = document.getElementById("study-note-notebooks");
    if (!container) return;
    container.replaceChildren();
    if (!cadernosEstudo.length) {
        const aviso = document.createElement("p");
        aviso.textContent = "Crie um caderno antes de registrar um estudo.";
        container.appendChild(aviso);
        return;
    }
    cadernosEstudo.forEach(caderno => {
        const label = document.createElement("label");
        label.className = "study-notebook-checkbox";
        const radio = document.createElement("input");
        radio.type = "radio";
        radio.name = "notebook_id";
        radio.value = caderno.id;
        radio.checked = cadernoAtual?.id === caderno.id;
        radio.addEventListener("change", async () => {
            await carregarTemasEstudo(caderno.id);
        });
        const texto = document.createElement("span");
        texto.textContent = caderno.title;
        label.append(radio, texto);
        container.appendChild(label);
    });
}

async function carregarTemasEstudo(notebookId, topicSelecionado = null, subtopicSelecionado = null) {
    const topicSelect = document.getElementById("study-note-topic");
    const subtopicSelect = document.getElementById("study-note-subtopic");
    if (!topicSelect || !subtopicSelect) return;
    topicSelect.replaceChildren(new Option("Sem tema", ""));
    subtopicSelect.replaceChildren(new Option("Sem subtópico", ""));
    temasEstudoAtual = [];
    subtopicosEstudoAtual = [];
    if (!notebookId) { atualizarControlesSubtopico(false); return; }
    try {
        const resultado = await requisicao("list-topics", { notebook_id: notebookId });
        if (!resultado?.success || !Array.isArray(resultado.topics)) throw new Error(resultado?.error || "Não foi possível carregar os temas.");
        temasEstudoAtual = resultado.topics;
        temasEstudoAtual.forEach(tema => topicSelect.add(new Option(tema.title, tema.id)));
        const topicUp = document.getElementById("study-topic-up");
        const topicDown = document.getElementById("study-topic-down");
        if (topicUp) topicUp.disabled = true;
        if (topicDown) topicDown.disabled = true;
        if (topicSelecionado && temasEstudoAtual.some(item => item.id === topicSelecionado)) topicSelect.value = topicSelecionado;
        const selectedTopicIndex = temasEstudoAtual.findIndex(item => item.id === topicSelect.value);
        if (topicUp) topicUp.disabled = selectedTopicIndex <= 0;
        if (topicDown) topicDown.disabled = selectedTopicIndex < 0 || selectedTopicIndex >= temasEstudoAtual.length - 1;
        await carregarSubtopicosEstudo(topicSelect.value, subtopicSelecionado);
    } catch (error) {
        console.error("Falha ao carregar temas do caderno:", error);
        atualizarControlesSubtopico(false);
    }
}

function atualizarControlesSubtopico(habilitado) {
    const select = document.getElementById("study-note-subtopic");
    if (select) select.disabled = !habilitado;
    ["study-subtopic-create", "study-subtopic-rename", "study-subtopic-delete", "study-subtopic-up", "study-subtopic-down"].forEach(id => {
        const button = document.getElementById(id);
        if (button) button.disabled = !habilitado;
    });
}

async function carregarSubtopicosEstudo(topicId, subtopicSelecionado = null) {
    const select = document.getElementById("study-note-subtopic");
    if (!select) return;
    select.replaceChildren(new Option("Sem subtópico", ""));
    subtopicosEstudoAtual = [];
    if (!topicId) { atualizarControlesSubtopico(false); return; }
    try {
        const resultado = await requisicao("list-subtopics", { topic_id: topicId });
        if (!resultado?.success || !Array.isArray(resultado.subtopics)) throw new Error(resultado?.error || "Não foi possível carregar os subtópicos.");
        subtopicosEstudoAtual = resultado.subtopics;
        subtopicosEstudoAtual.forEach(item => select.add(new Option(item.title, item.id)));
        if (subtopicSelecionado && subtopicosEstudoAtual.some(item => item.id === subtopicSelecionado)) select.value = subtopicSelecionado;
        atualizarControlesSubtopico(true);
        const selectedSubtopicIndex = subtopicosEstudoAtual.findIndex(item => item.id === select.value);
        const subtopicUp = document.getElementById("study-subtopic-up");
        const subtopicDown = document.getElementById("study-subtopic-down");
        if (subtopicUp) subtopicUp.disabled = selectedSubtopicIndex <= 0;
        if (subtopicDown) subtopicDown.disabled = selectedSubtopicIndex < 0 || selectedSubtopicIndex >= subtopicosEstudoAtual.length - 1;
    } catch (error) {
        console.error("Falha ao carregar subtópicos:", error);
        atualizarControlesSubtopico(false);
    }
}

function configurarDialogoTaxonomia() {
    const dialog = document.getElementById("study-taxonomy-dialog");
    const form = document.getElementById("study-taxonomy-dialog-form");
    const cancel = document.getElementById("study-taxonomy-dialog-cancel");
    const close = document.getElementById("study-taxonomy-dialog-close");

    if (!dialog || !form || dialog.dataset.listenersConfigured === "true") return;

    form.addEventListener("submit", evento => {
        evento.preventDefault();

        const mode = dialog.dataset.mode || "input";
        const input = document.getElementById("study-taxonomy-dialog-input");
        const status = document.getElementById("study-taxonomy-dialog-status");

        if (mode === "input") {
            const value = input?.value.trim() || "";
            if (!value) {
                if (status) {
                    status.textContent = "Informe um nome antes de continuar.";
                    status.hidden = false;
                }
                input?.focus();
                return;
            }
            concluirDialogoTaxonomia(value);
            return;
        }

        concluirDialogoTaxonomia(mode === "confirm");
    });

    [cancel, close].forEach(button => {
        button?.addEventListener("click", () => concluirDialogoTaxonomia(null));
    });

    dialog.addEventListener("click", evento => {
        if (evento.target === dialog) concluirDialogoTaxonomia(null);
    });

    dialog.addEventListener("close", () => {
        // Escape e outros fechamentos nativos também resolvem a Promise.
        if (resolverDialogoTaxonomia) {
            const resolve = resolverDialogoTaxonomia;
            resolverDialogoTaxonomia = null;
            resolve(null);
        }
    });

    dialog.dataset.listenersConfigured = "true";
}

function concluirDialogoTaxonomia(resultado) {
    const dialog = document.getElementById("study-taxonomy-dialog");
    const resolve = resolverDialogoTaxonomia;
    resolverDialogoTaxonomia = null;

    if (dialog?.open) dialog.close();
    if (resolve) resolve(resultado);
}

function abrirDialogoTaxonomia({
    mode = "input",
    title,
    description,
    label = "Nome",
    value = "",
    placeholder = "Digite um nome",
    confirmText = "Salvar",
} = {}) {
    return new Promise(resolve => {
        const dialog = document.getElementById("study-taxonomy-dialog");
        const titleElement = document.getElementById("study-taxonomy-dialog-title");
        const descriptionElement = document.getElementById("study-taxonomy-dialog-description");
        const field = document.getElementById("study-taxonomy-dialog-field");
        const labelElement = document.getElementById("study-taxonomy-dialog-label");
        const input = document.getElementById("study-taxonomy-dialog-input");
        const status = document.getElementById("study-taxonomy-dialog-status");
        const cancel = document.getElementById("study-taxonomy-dialog-cancel");
        const submit = document.getElementById("study-taxonomy-dialog-submit");

        if (!dialog || !titleElement || !descriptionElement || !input || !submit) {
            console.error("Dialog de tema/subtópico não encontrado no HTML.");
            resolve(null);
            return;
        }

        if (dialog.open) concluirDialogoTaxonomia(null);
        resolverDialogoTaxonomia = resolve;
        dialog.dataset.mode = mode;
        dialog.classList.toggle("is-danger", mode === "confirm");

        titleElement.textContent = title || "Organizar estudo";
        descriptionElement.textContent = description || "";
        labelElement.textContent = label;
        input.value = value;
        input.placeholder = placeholder;
        field.hidden = mode !== "input";
        cancel.hidden = mode === "message";
        submit.textContent = mode === "confirm" ? "Excluir" : mode === "message" ? "Entendi" : confirmText;
        submit.classList.toggle("study-taxonomy-dialog-danger", mode === "confirm");

        if (status) {
            status.hidden = true;
            status.textContent = "";
        }

        dialog.showModal();
        requestAnimationFrame(() => {
            if (mode === "input") input.focus();
            else submit.focus();
        });
    });
}

async function mostrarErroTaxonomia(mensagem, titulo = "Não foi possível concluir") {
    await abrirDialogoTaxonomia({
        mode: "message",
        title: titulo,
        description: mensagem || "Ocorreu um erro ao atualizar a organização do estudo.",
        confirmText: "Entendi",
    });
}

async function criarTemaEstudo() {
    const notebookId = document.querySelector('input[name="notebook_id"]:checked')?.value || cadernoAtual?.id;
    if (!notebookId) {
        await mostrarErroTaxonomia("Selecione um caderno antes de criar um tema.", "Caderno necessário");
        return;
    }

    const title = await abrirDialogoTaxonomia({
        mode: "input",
        title: "Novo tema",
        description: "Dê um nome ao tema que organizará este estudo.",
        label: "Nome do tema",
        placeholder: "Ex.: Graça e salvação",
        confirmText: "Criar tema",
    });

    if (typeof title !== "string") return;

    try {
        const resultado = await requisicao("create-topic", {
            notebook_id: notebookId,
            title: title.trim(),
        });
        if (!resultado?.success) throw new Error(resultado?.error || "Não foi possível criar o tema.");
        await carregarTemasEstudo(notebookId, resultado.topic.id);
    } catch (error) {
        console.error("Erro ao criar tema:", error);
        await mostrarErroTaxonomia(error.message, "Erro ao criar tema");
    }
}

async function renomearTemaEstudo() {
    const select = document.getElementById("study-note-topic");
    const tema = temasEstudoAtual.find(item => item.id === select?.value);
    if (!tema) return;

    const title = await abrirDialogoTaxonomia({
        mode: "input",
        title: "Renomear tema",
        description: "Altere o nome deste tema.",
        label: "Nome do tema",
        value: tema.title,
        placeholder: "Digite o novo nome",
        confirmText: "Salvar alterações",
    });

    if (typeof title !== "string") return;

    try {
        const resultado = await requisicao("rename-topic", {
            id: tema.id,
            title: title.trim(),
        });
        if (!resultado?.success) throw new Error(resultado?.error || "Não foi possível renomear o tema.");
        await carregarTemasEstudo(tema.notebook_id || document.querySelector('input[name="notebook_id"]:checked')?.value || cadernoAtual?.id, tema.id);
    } catch (error) {
        console.error("Erro ao renomear tema:", error);
        await mostrarErroTaxonomia(error.message, "Erro ao renomear tema");
    }
}

async function excluirTemaEstudo() {
    const select = document.getElementById("study-note-topic");
    const tema = temasEstudoAtual.find(item => item.id === select?.value);
    if (!tema) return;

    const confirmou = await abrirDialogoTaxonomia({
        mode: "confirm",
        title: "Excluir tema",
        description: `Deseja excluir o tema “${tema.title}”? Os estudos não serão excluídos.`,
    });
    if (!confirmou) return;

    try {
        const resultado = await requisicao("delete-topic", { id: tema.id });
        if (!resultado?.success) throw new Error(resultado?.error || "Não foi possível excluir o tema.");
        const notebookId = document.querySelector('input[name="notebook_id"]:checked')?.value || cadernoAtual?.id;
        await carregarTemasEstudo(notebookId);
    } catch (error) {
        console.error("Erro ao excluir tema:", error);
        await mostrarErroTaxonomia(error.message, "Erro ao excluir tema");
    }
}

async function criarSubtopicoEstudo() {
    const topicId = document.getElementById("study-note-topic")?.value;
    if (!topicId) {
        await mostrarErroTaxonomia("Selecione um tema antes de criar um subtópico.", "Tema necessário");
        return;
    }

    const title = await abrirDialogoTaxonomia({
        mode: "input",
        title: "Novo subtópico",
        description: "Dê um nome ao subtópico deste tema.",
        label: "Nome do subtópico",
        placeholder: "Ex.: Contexto histórico",
        confirmText: "Criar subtópico",
    });

    if (typeof title !== "string") return;

    try {
        const resultado = await requisicao("create-subtopic", {
            topic_id: topicId,
            title: title.trim(),
        });
        if (!resultado?.success) throw new Error(resultado?.error || "Não foi possível criar o subtópico.");
        await carregarSubtopicosEstudo(topicId, resultado.subtopic.id);
    } catch (error) {
        console.error("Erro ao criar subtópico:", error);
        await mostrarErroTaxonomia(error.message, "Erro ao criar subtópico");
    }
}

async function renomearSubtopicoEstudo() {
    const select = document.getElementById("study-note-subtopic");
    const item = subtopicosEstudoAtual.find(sub => sub.id === select?.value);
    if (!item) return;

    const title = await abrirDialogoTaxonomia({
        mode: "input",
        title: "Renomear subtópico",
        description: "Altere o nome deste subtópico.",
        label: "Nome do subtópico",
        value: item.title,
        placeholder: "Digite o novo nome",
        confirmText: "Salvar alterações",
    });

    if (typeof title !== "string") return;

    try {
        const resultado = await requisicao("rename-subtopic", {
            id: item.id,
            title: title.trim(),
        });
        if (!resultado?.success) throw new Error(resultado?.error || "Não foi possível renomear o subtópico.");
        await carregarSubtopicosEstudo(item.topic_id, item.id);
    } catch (error) {
        console.error("Erro ao renomear subtópico:", error);
        await mostrarErroTaxonomia(error.message, "Erro ao renomear subtópico");
    }
}

async function excluirSubtopicoEstudo() {
    const select = document.getElementById("study-note-subtopic");
    const item = subtopicosEstudoAtual.find(sub => sub.id === select?.value);
    if (!item) return;

    const confirmou = await abrirDialogoTaxonomia({
        mode: "confirm",
        title: "Excluir subtópico",
        description: `Deseja excluir o subtópico “${item.title}”? Os estudos não serão excluídos.`,
    });
    if (!confirmou) return;

    try {
        const resultado = await requisicao("delete-subtopic", { id: item.id });
        if (!resultado?.success) throw new Error(resultado?.error || "Não foi possível excluir o subtópico.");
        await carregarSubtopicosEstudo(item.topic_id);
    } catch (error) {
        console.error("Erro ao excluir subtópico:", error);
        await mostrarErroTaxonomia(error.message, "Erro ao excluir subtópico");
    }
}

async function moverTemaEstudo(direcao) {
    const select = document.getElementById("study-note-topic");
    const indice = temasEstudoAtual.findIndex(item => item.id === select?.value);
    const destino = indice + direcao;
    if (indice < 0 || destino < 0 || destino >= temasEstudoAtual.length) return;
    const itens = [...temasEstudoAtual];
    [itens[indice], itens[destino]] = [itens[destino], itens[indice]];
    try {
        const resultado = await requisicao("reorder-topics", { items: itens.map((item, index) => ({ id: item.id, sort_order: index })) });
        if (!resultado?.success) throw new Error(resultado?.error || "Não foi possível reordenar os temas.");
        await carregarTemasEstudo(cadernoAtual?.id, itens[destino].id);
    } catch (error) {
        console.error("Erro ao reordenar temas:", error);
        await mostrarErroTaxonomia(error.message, "Erro ao reordenar temas");
    }
}

async function moverSubtopicoEstudo(direcao) {
    const topicId = document.getElementById("study-note-topic")?.value;
    const select = document.getElementById("study-note-subtopic");
    const indice = subtopicosEstudoAtual.findIndex(item => item.id === select?.value);
    const destino = indice + direcao;
    if (!topicId || indice < 0 || destino < 0 || destino >= subtopicosEstudoAtual.length) return;
    const itens = [...subtopicosEstudoAtual];
    [itens[indice], itens[destino]] = [itens[destino], itens[indice]];
    try {
        const resultado = await requisicao("reorder-subtopics", { topic_id: topicId, items: itens.map((item, index) => ({ id: item.id, sort_order: index })) });
        if (!resultado?.success) throw new Error(resultado?.error || "Não foi possível reordenar os subtópicos.");
        await carregarSubtopicosEstudo(topicId, itens[destino].id);
    } catch (error) {
        console.error("Erro ao reordenar subtópicos:", error);
        await mostrarErroTaxonomia(error.message, "Erro ao reordenar subtópicos");
    }
}


function limparHtmlEstudo(html) {
    const permitido = new Set([
        "P", "BR", "STRONG", "B", "EM", "I",
        "U", "S", "UL", "OL", "LI",
        "BLOCKQUOTE", "H2", "H3", "A"
    ]);

    const documento = new DOMParser().parseFromString(
        html || "",
        "text/html"
    );

    function limparElemento(elemento) {
        [...elemento.children].forEach(filho => {
            limparElemento(filho);

            if (!permitido.has(filho.tagName)) {
                filho.replaceWith(...filho.childNodes);
                return;
            }

            [...filho.attributes].forEach(atributo => {
                if (
                    filho.tagName !== "A" ||
                    !["href", "target"].includes(atributo.name)
                ) {
                    filho.removeAttribute(atributo.name);
                }
            });

            if (filho.tagName === "A") {
                const href = filho.getAttribute("href") || "";

                if (!/^https?:\/\//i.test(href)) {
                    filho.removeAttribute("href");
                }

                filho.setAttribute("rel", "noopener noreferrer");
                filho.setAttribute("target", "_blank");
            }
        });
    }

    limparElemento(documento.body);

    return documento.body.innerHTML;
}


async function salvarEstudo(evento) {
    evento?.preventDefault?.();

    if (estudoSalvando) return;

    const formulario = document.getElementById("study-note-form");
    const status = document.getElementById("study-note-form-status");
    const botaoSalvar = document.getElementById("study-note-submit");
    const campoTitulo = document.getElementById("study-note-title");

    const exibirStatus = mensagem => {
        if (status) {
            status.textContent = mensagem;
            status.hidden = false;
            status.setAttribute("role", "status");
            status.scrollIntoView({ behavior: "smooth", block: "nearest" });
        } else {
            console.error("Status do formulário de estudo não encontrado:", mensagem);
        }
    };

    if (!formulario || !status || !botaoSalvar || !campoTitulo) {
        console.error("Formulário de estudo incompleto.", {
            formulario: Boolean(formulario),
            status: Boolean(status),
            botaoSalvar: Boolean(botaoSalvar),
            campoTitulo: Boolean(campoTitulo)
        });
        exibirStatus("Não foi possível preparar o formulário de estudo. Atualize a página e tente novamente.");
        return;
    }

    estudoSalvando = true;
    botaoSalvar.disabled = true;
    botaoSalvar.setAttribute("aria-busy", "true");
    botaoSalvar.textContent = "Salvando...";
    status.hidden = false;
    status.textContent = "Preparando o estudo para salvar...";

    const idEmEdicao = estudoEditandoId;
    let estudoPersistido = false;
    let idEstudoSalvo = idEmEdicao || null;
    let cadernoSalvoId = null;

    try {
        const titulo = String(campoTitulo.value || "").trim();
        if (!titulo) {
            exibirStatus("Informe um título para o estudo.");
            campoTitulo.focus();
            return;
        }

        const notebookId =
            document.querySelector('input[name="notebook_id"]:checked')?.value ||
            cadernoAtual?.id ||
            null;

        if (!notebookId) {
            exibirStatus("Selecione um caderno para este estudo.");
            return;
        }

        const livros = obterLivrosParaEstudo();
        const listaReferencias = Array.isArray(referenciasEstudo)
            ? referenciasEstudo
            : [];
        const referenciasSelecionadas = listaReferencias.filter(
            referencia => Boolean(referencia?.book)
        );

        const referencias = referenciasSelecionadas.map(referencia => {
            const livro = livros.find(item => item.id === referencia.book);
            if (!livro) return null;

            const chapter = Number(referencia.chapter);
            const inicio = Number(referencia.start_verse);
            const fim = Number(referencia.end_verse);

            if (
                !Number.isInteger(chapter) || chapter < 1 ||
                !Number.isInteger(inicio) || inicio < 1 ||
                !Number.isInteger(fim) || fim < inicio
            ) {
                return null;
            }

            const intervalo = inicio === fim ? `${inicio}` : `${inicio}-${fim}`;
            return {
                bible_reference: `${livro.id}.${chapter}.${intervalo}`,
                note: null
            };
        });

        if (referencias.some(referencia => !referencia)) {
            exibirStatus("Confira os livros, capítulos e versículos selecionados.");
            return;
        }

        const tipoEstudo = document.querySelector(
            'input[name="study_type"]:checked'
        )?.value || "passage";

        if (tipoEstudo === "connection" && referencias.length < 2) {
            exibirStatus("Para um estudo de conexão, selecione pelo menos duas referências bíblicas.");
            return;
        }

        const secoesConteudo = [
            ["O que compreendemos", "study-understandings"],
            ["O que aprendemos sobre Deus", "study-about-god"],
            ["O que aprendemos sobre nós", "study-about-us"],
            ["Aplicações para a vida", "study-applications"],
            ["Dúvidas", "study-questions"],
            ["Anotações livres", "study-free-notes"]
        ];

        const content = secoesConteudo.map(([rotulo, id]) => {
            const editor = document.getElementById(id);
            const html = limparHtmlEstudo(editor?.innerHTML || "").trim();
            return html ? `<h3>${rotulo}</h3>${html}` : "";
        }).filter(Boolean).join("\n");

        const conteudo = {
            title: titulo,
            notebook_id: notebookId,
            topic_id: document.getElementById("study-note-topic")?.value || null,
            subtopic_id: document.getElementById("study-note-subtopic")?.value || null,
            content,
            summary: null,
            bible_reference: referencias[0]?.bible_reference || null,
            references: referencias
        };

        cadernoSalvoId = notebookId;
        status.textContent = "Enviando estudo para sua conta...";

        const resultado = await requisicao(
            idEmEdicao ? "study-update-note" : "study-create-note",
            idEmEdicao ? { id: idEmEdicao, ...conteudo } : conteudo
        );

        if (!resultado?.success || !resultado.note?.id && !idEmEdicao) {
            throw new Error(resultado?.error || "O servidor não confirmou o salvamento do estudo.");
        }

        estudoPersistido = true;
        idEstudoSalvo = idEmEdicao || resultado.note.id;

        // Fecha e limpa o formulário somente depois da confirmação do servidor.
        const modal = document.getElementById("study-note-modal");
        if (modal?.open) modal.close();

        estudoEditandoId = null;
        formulario.reset();
        document.getElementById("study-note-modal-title").textContent = "Novo estudo";
        document.querySelectorAll(".study-rich-editor").forEach(editor => {
            editor.innerHTML = "";
        });
        referenciasEstudo = [criarReferenciaVazia()];
        renderizarReferenciasEstudo();

        elementoComFocoAnterior?.focus();
        elementoComFocoAnterior = null;

        // A gravação já foi concluída. Falha ao atualizar a lista não deve
        // sugerir que o usuário precisa salvar novamente.
        try {
            if (cadernoAtual?.id === cadernoSalvoId) {
                await carregarEstudosCaderno(cadernoSalvoId);
            } else {
                await carregarCadernos();
                const cadernoSalvo = cadernosEstudo.find(item => item.id === cadernoSalvoId);
                if (cadernoSalvo) await abrirCaderno(cadernoSalvoId);
            }

            if (idEmEdicao && idEstudoSalvo) {
                await abrirEstudo(idEstudoSalvo);
            }
        } catch (refreshError) {
            console.error("Estudo salvo, mas a lista não pôde ser atualizada:", refreshError);
        }

        console.info("Estudo salvo com sucesso.", {
            action: idEmEdicao ? "study-update-note" : "study-create-note",
            studyId: idEstudoSalvo,
            notebookId: cadernoSalvoId
        });
    } catch (error) {
        console.error("Erro ao salvar estudo:", error);
        exibirStatus(error?.message || "Não foi possível salvar o estudo. Consulte o Console para mais detalhes.");
    } finally {
        estudoSalvando = false;
        botaoSalvar.disabled = false;
        botaoSalvar.removeAttribute("aria-busy");
        botaoSalvar.textContent = estudoEditandoId ? "Salvar alterações" : "Salvar estudo";

        if (estudoPersistido) {
            status.hidden = true;
            status.textContent = "";
        }
    }
}


async function abrirEdicaoCaderno(cadernoId) {
    const caderno = cadernosEstudo.find(item => item.id === cadernoId);
    if (!caderno) return;

    const modal = document.getElementById("study-notebook-modal");
    const formulario = document.getElementById("study-notebook-form");
    if (!modal || !formulario || modal.open) return;

    elementoComFocoAnterior = document.activeElement;
    formulario.reset();
    document.getElementById("study-notebook-title").value = caderno.title || "";
    document.getElementById("study-notebook-description").value = caderno.description || "";
    document.getElementById("study-notebook-submit").textContent = "Salvar alterações";
    document.getElementById("study-notebook-form-status").hidden = true;
    cadernoEditandoId = caderno.id;
    modal.showModal();
    requestAnimationFrame(() => document.getElementById("study-notebook-title")?.focus());
}

async function excluirCaderno(cadernoId) {
    const caderno = cadernosEstudo.find(item => item.id === cadernoId);
    if (!caderno) return;

    const confirmou = window.confirm(
        `Excluir permanentemente o caderno "${caderno.title}"?\n\nOs estudos continuarão salvos, mas deixarão de pertencer a este caderno.`
    );
    if (!confirmou) return;

    try {
        const resultado = await requisicao("study-delete-notebook", {
            id: cadernoId,
            confirm: true
        });
        if (!resultado?.success) throw new Error(resultado?.error || "Não foi possível excluir o caderno.");

        if (cadernoAtual?.id === cadernoId) voltarParaCadernos();
        await carregarCadernos();
    } catch (error) {
        console.error("Erro ao excluir caderno:", error);
        alert(error.message || "Não foi possível excluir o caderno.");
    }
}

async function abrirEdicaoEstudo(estudoId) {
    const modalLeitura = document.getElementById("study-view-modal");
    if (!estudoId) return;

    try {
        const resultado = await requisicao("study-get-note", { id: estudoId });
        if (!resultado?.success || !resultado.note) throw new Error(resultado?.error || "Não foi possível carregar o estudo.");

        const abriuAntes = document.getElementById("study-note-modal")?.open;
        if (abriuAntes) return;

        await abrirModalEstudo();
        const modal = document.getElementById("study-note-modal");
        const status = document.getElementById("study-note-form-status");
        if (!modal?.open || !bibleIndex?.books?.length) throw new Error("Não foi possível preparar o formulário de edição.");

        const estudo = resultado.note;
        document.getElementById("study-note-title").value = estudo.title || "";
        renderizarSelecaoCadernosEstudo();
        document.querySelectorAll('input[name="notebook_id"]').forEach(input => {
            input.checked = input.value === estudo.notebook_id;
        });
        await carregarTemasEstudo(estudo.notebook_id, estudo.topic_id, estudo.subtopic_id);

        referenciasEstudo = (resultado.references || []).map(ref => {
            const match = String(ref.bible_reference || "").match(/^([A-Z0-9]{3})\.(\d+)\.(\d+)(?:-(\d+))?$/);
            if (!match) return null;
            return { book: match[1], chapter: Number(match[2]), start_verse: Number(match[3]), end_verse: Number(match[4] || match[3]) };
        }).filter(Boolean);
        if (!referenciasEstudo.length) referenciasEstudo = [criarReferenciaVazia()];
        const tipoDerivado = referenciasEstudo.length > 1 ? "connection" : "passage";
        const radioTipo = document.querySelector(`input[name="study_type"][value="${tipoDerivado}"]`);
        if (radioTipo) radioTipo.checked = true;
        renderizarReferenciasEstudo();

        const campos = [
            ["study-understandings", "O que compreendemos"],
            ["study-about-god", "O que aprendemos sobre Deus"],
            ["study-about-us", "O que aprendemos sobre nós"],
            ["study-applications", "Aplicações para a vida"],
            ["study-questions", "Dúvidas"],
            ["study-free-notes", "Anotações livres"]
        ];
        const parser = new DOMParser();
        const doc = parser.parseFromString(estudo.content || "", "text/html");
        campos.forEach(([elementId, heading]) => {
            const headingNode = [...doc.querySelectorAll("h3")].find(node => node.textContent.trim() === heading);
            const editor = document.getElementById(elementId);
            if (!editor) return;
            if (!headingNode) { editor.innerHTML = ""; return; }
            let html = "";
            for (let node = headingNode.nextElementSibling; node && node.tagName !== "H3"; node = node.nextElementSibling) html += node.outerHTML;
            editor.innerHTML = limparHtmlEstudo(html);
        });

        estudoEditandoId = estudoId;
        document.getElementById("study-note-modal-title").textContent = "Editar estudo";
        document.getElementById("study-note-submit").textContent = "Salvar alterações";
        if (status) { status.hidden = true; status.textContent = ""; }
        modalLeitura?.close();
    } catch (error) {
        console.error("Erro ao preparar edição do estudo:", error);
        alert(error.message || "Não foi possível editar o estudo.");
    }
}

async function excluirEstudo(estudoId) {
    if (!estudoId) return;
    const confirmou = window.confirm(
        "Excluir permanentemente este estudo?\n\nO conteúdo e as referências associadas serão removidos. Esta ação não pode ser desfeita."
    );
    if (!confirmou) return;

    try {
        const resultado = await requisicao("study-delete-note", {
            id: estudoId,
            confirm: true
        });
        if (!resultado?.success) throw new Error(resultado?.error || "Não foi possível excluir o estudo.");

        document.getElementById("study-view-modal")?.close();
        estudoVisualizadoId = null;
        if (cadernoAtual?.id) await carregarEstudosCaderno(cadernoAtual.id);
    } catch (error) {
        console.error("Erro ao excluir estudo:", error);
        alert(error.message || "Não foi possível excluir o estudo.");
    }
}


function carregarEstilosYouVersion(stylesheets = []) {
    stylesheets.forEach(stylesheet => {
        if (!stylesheet?.href || !stylesheet?.kind) return;

        const existente = Array.from(
            document.querySelectorAll("link[data-yv-stylesheet]")
        ).find(link => link.dataset.yvStylesheet === stylesheet.kind);

        if (existente) return;

        const link = document.createElement("link");
        link.rel = stylesheet.rel || "stylesheet";
        link.href = stylesheet.href;
        link.dataset.yvStylesheet = stylesheet.kind;

        document.head.appendChild(link);
    });
}


async function carregarIndiceBiblia() {
    if (bibleCarregada) return true;

    // Se outra área já iniciou o carregamento, aguarda sua conclusão.
    if (bibleCarregando) {
        while (bibleCarregando) {
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        return bibleCarregada;
    }

    const status = document.getElementById("bible-status");
    const livroSelect = document.getElementById("bible-book-select");
    const capituloSelect = document.getElementById("bible-chapter-select");

    bibleCarregando = true;
    status.hidden = false;
    status.textContent = "Carregando os livros da Bíblia...";

    try {
    const resultado = await obterIndiceBiblia();
        if (!resultado?.success || !Array.isArray(resultado.index?.books)) {
            throw new Error("Não foi possível carregar os livros bíblicos.");
        }

        livroSelect.innerHTML = "";
        capituloSelect.innerHTML = "";

        const grupos = {
            old_testament: "Antigo Testamento",
            new_testament: "Novo Testamento",
            deuterocanon: "Deuterocanônicos"
        };

        const livrosPorCanon = {};

        bibleIndex.books.forEach(livro => {
            const canon = livro.canon || "other";

            if (!livrosPorCanon[canon]) {
                livrosPorCanon[canon] = [];
            }

            livrosPorCanon[canon].push(livro);
        });

        Object.entries(livrosPorCanon).forEach(([canon, livros]) => {
            const grupo = document.createElement("optgroup");
            grupo.label = grupos[canon] || "Outros livros";

            livros.forEach(livro => {
                const opcao = document.createElement("option");
                opcao.value = livro.id;
                opcao.textContent = livro.title;
                grupo.appendChild(opcao);
            });

            livroSelect.appendChild(grupo);
        });

        livroSelect.disabled = false;

        livroSelect.addEventListener("change", () => {
            selecionarLivro(livroSelect.value);
        });

        capituloSelect.addEventListener("change", () => {
            carregarCapituloBiblia(capituloSelect.value);
        });

        document.getElementById("bible-previous-button")
            .addEventListener("click", () => navegarCapituloBiblia(-1));

        document.getElementById("bible-next-button")
            .addEventListener("click", () => navegarCapituloBiblia(1));

        bibleCarregada = true;

        if (bibleIndex.books.length > 0) {
            selecionarLivro(bibleIndex.books[0].id);
        } else {
            status.textContent = "Nenhum livro foi encontrado.";
            bibleCarregada = false;
        }

        return bibleCarregada;

    } catch (error) {
        console.error("Erro ao carregar a Bíblia:", error);
        if (status) {
            status.hidden = false;
            status.textContent = "Não foi possível carregar a biblioteca bíblica. Tente novamente.";
        }
        bibleCarregada = false;
        return false;
    } finally {
        bibleCarregando = false;
    }
}


function selecionarLivro(livroId) {
    const livroSelect = document.getElementById("bible-book-select");
    const capituloSelect = document.getElementById("bible-chapter-select");
    const status = document.getElementById("bible-status");

    const indiceLivro = bibleIndex.books.findIndex(
        livro => livro.id === livroId
    );

    if (indiceLivro < 0) return;

    bibleLivroSelecionado = indiceLivro;
    bibleCapituloSelecionado = 0;

    const livro = bibleIndex.books[indiceLivro];

    livroSelect.value = livro.id;
    capituloSelect.innerHTML = "";

    (livro.chapters || []).forEach(capitulo => {
        const opcao = document.createElement("option");
        opcao.value = capitulo.passage_id;
        opcao.textContent = capitulo.title;
        capituloSelect.appendChild(opcao);
    });

    capituloSelect.disabled = !livro.chapters?.length;

    if (!livro.chapters?.length) {
        status.hidden = false;
        status.textContent = "Não há capítulos disponíveis para este livro.";
        document.getElementById("bible-reading").hidden = true;
        atualizarNavegacaoBiblia();
        return;
    }

    carregarCapituloBiblia(livro.chapters[0].passage_id);
}



const CROSS_REFERENCE_BOOK_IDS = {
    gen: "GEN", genesis: "GEN",
    ex: "EXO", exod: "EXO", exodus: "EXO",
    lev: "LEV", leviticus: "LEV",
    num: "NUM", numbers: "NUM",
    deut: "DEU", deuteronomy: "DEU",
    josh: "JOS", joshua: "JOS",
    judg: "JDG", judges: "JDG",
    ruth: "RUT", rut: "RUT",
    "1 sam": "1SA", "1 samuel": "1SA", "i samuel": "1SA",
    "2 sam": "2SA", "2 samuel": "2SA", "ii samuel": "2SA",
    "1 kgs": "1KI", "1 kings": "1KI", "i kings": "1KI",
    "2 kgs": "2KI", "2 kings": "2KI", "ii kings": "2KI",
    "1 chr": "1CH", "1 chron": "1CH", "1 chronicles": "1CH",
    "2 chr": "2CH", "2 chron": "2CH", "2 chronicles": "2CH",
    ezra: "EZR", ezr: "EZR",
    neh: "NEH", nehemiah: "NEH",
    esth: "EST", esther: "EST",
    job: "JOB",
    ps: "PSA", psa: "PSA", psalm: "PSA", psalms: "PSA",
    prov: "PRO", proverbs: "PRO",
    eccl: "ECC", ecclesiastes: "ECC",
    song: "SNG", "song of songs": "SNG", "song of solomon": "SNG", sos: "SNG",
    isa: "ISA", isaiah: "ISA",
    jer: "JER", jeremiah: "JER",
    lam: "LAM", lamentations: "LAM",
    ezek: "EZK", ezekiel: "EZK",
    dan: "DAN", daniel: "DAN",
    hos: "HOS", hosea: "HOS",
    joel: "JOL", jol: "JOL",
    amos: "AMO", amo: "AMO",
    obad: "OBA", obadiah: "OBA",
    jonah: "JON", jon: "JON",
    mic: "MIC", micah: "MIC",
    nah: "NAM", nahum: "NAM",
    hab: "HAB", habakkuk: "HAB",
    zeph: "ZEP", zephaniah: "ZEP",
    hag: "HAG", haggai: "HAG",
    zech: "ZEC", zechariah: "ZEC",
    mal: "MAL", malachi: "MAL",
    matt: "MAT", matthew: "MAT",
    mark: "MRK", mk: "MRK",
    luke: "LUK", lk: "LUK",
    john: "JHN", jn: "JHN",
    acts: "ACT", acts: "ACT",
    rom: "ROM", romans: "ROM",
    "1 cor": "1CO", "1 corinthians": "1CO",
    "2 cor": "2CO", "2 corinthians": "2CO",
    gal: "GAL", galatians: "GAL",
    eph: "EPH", ephesians: "EPH",
    phil: "PHP", philippians: "PHP",
    col: "COL", colossians: "COL",
    "1 thess": "1TH", "1 thessalonians": "1TH",
    "2 thess": "2TH", "2 thessalonians": "2TH",
    "1 tim": "1TI", "1 timothy": "1TI",
    "2 tim": "2TI", "2 timothy": "2TI",
    titus: "TIT", tit: "TIT",
    phlm: "PHM", philemon: "PHM", phm: "PHM",
    heb: "HEB", hebrews: "HEB",
    jas: "JAS", james: "JAS",
    "1 pet": "1PE", "1 peter": "1PE",
    "2 pet": "2PE", "2 peter": "2PE",
    "1 john": "1JN", "1 jn": "1JN",
    "2 john": "2JN", "2 jn": "2JN",
    "3 john": "3JN", "3 jn": "3JN",
    jude: "JUD", jud: "JUD",
    rev: "REV", revelation: "REV"
};

function normalizarNomeLivroReferencia(valor) {
    return String(valor || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/\./g, "")
        .replace(/\s+/g, " ")
        .trim();
}

function resolverLivroReferencia(nome) {
    const normalizado = normalizarNomeLivroReferencia(nome);
    const codigo = CROSS_REFERENCE_BOOK_IDS[normalizado];

    if (codigo) {
        const encontrado = bibleIndex?.books?.find(
            livro => String(livro.id).toUpperCase() === codigo
        );
        if (encontrado) return encontrado;
    }

    return bibleIndex?.books?.find(livro => {
        const valores = [
            livro.id,
            livro.title,
            livro.name,
            livro.abbreviation,
            livro.localized_title,
            livro.localized_abbreviation
        ];

        return valores.some(
            valor => normalizarNomeLivroReferencia(valor) === normalizado
        );
    }) || null;
}

function interpretarReferenciaCruzada(valor) {
    const raw = String(valor || "").trim();
    if (!raw) return null;

    // Formato interno usado anteriormente: GEN.1.1 ou GEN.1.1-3.
    let match = raw.match(
        /^([A-Z0-9]{3})\.(\d+)\.(\d+)(?:-(\d+))?$/i
    );

    if (match) {
        const livro = resolverLivroReferencia(match[1]);
        if (!livro) return null;

        return {
            book: livro.id,
            chapter: Number(match[2]),
            verse: Number(match[3]),
            label: `${livro.title || match[1]} ${match[2]}:${match[3]}${match[4] ? `–${match[4]}` : ""}`
        };
    }

    // Formato publicado pelo dataset: Prov 8:22-24, 1 John 1:1 etc.
    match = raw.match(
        /^(.+?)\s+(\d+):(\d+)(?:\s*[-–]\s*(?:(\d+):)?(\d+))?$/i
    );

    if (!match) return null;

    const livro = resolverLivroReferencia(match[1]);
    if (!livro) return null;

    const chapter = Number(match[2]);
    const verse = Number(match[3]);
    const endChapter = match[4] ? Number(match[4]) : chapter;
    const endVerse = match[5] ? Number(match[5]) : null;

    if (
        !Number.isInteger(chapter) || chapter < 1 ||
        !Number.isInteger(verse) || verse < 1 ||
        !Number.isInteger(endChapter) || endChapter < chapter ||
        (endVerse !== null && (!Number.isInteger(endVerse) || endVerse < 1))
    ) {
        return null;
    }

    const rangeLabel = endVerse === null
        ? ""
        : endChapter === chapter
            ? `–${endVerse}`
            : `–${endChapter}:${endVerse}`;

    return {
        book: livro.id,
        chapter,
        verse,
        label: `${livro.title || match[1]} ${chapter}:${verse}${rangeLabel}`
    };
}

async function renderizarReferenciasNavegaveis(container, valor) {
    const raw = String(valor || "").trim();
    await obterIndiceBiblia();

    if (!raw) {
        container.textContent = "Referência relacionada não informada.";
        return;
    }

    // O dataset pode entregar várias passagens numa única string separada por |.
    const partes = raw.split(/\s*[|;]\s*/).filter(Boolean);
    let renderizouBotao = false;

    partes.forEach((parte, index) => {
        if (index > 0) container.appendChild(document.createTextNode(" · "));

        const referencia = interpretarReferenciaCruzada(parte);
        if (!referencia) {
            container.appendChild(document.createTextNode(parte));
            return;
        }

        const button = document.createElement("button");
        button.type = "button";
        button.className = "bible-cross-reference-link";
        button.textContent = referencia.label;
        button.title = `Abrir ${referencia.label}`;
        button.addEventListener("click", async () => {
            await carregarIndiceBiblia();
            navegarPara("biblia");
            await abrirReferenciaCruzada({
                book: referencia.book,
                chapter: referencia.chapter,
                verse: referencia.verse
            });
        });

        container.appendChild(button);
        renderizouBotao = true;
    });

    if (!renderizouBotao && !container.textContent.trim()) {
        container.textContent = raw;
    }
}

async function carregarReferenciasVersiculo(book, chapter, verse, painel) {
    const chave = `${book}.${chapter}.${verse}`;

    painel.replaceChildren();

    const carregando = document.createElement("p");
    carregando.textContent = "Carregando referências...";
    painel.appendChild(carregando);

    try {
        let referencias = bibleReferenciasCache.get(chave);

        if (!referencias) {
            const resultado = await requisicao(
                "get-bible-cross-references",
                { book, chapter, verse }
            );

            if (!resultado?.success) {
                throw new Error(
                    resultado?.error ||
                    "Não foi possível carregar as referências."
                );
            }

            referencias = resultado.references || [];
            bibleReferenciasCache.set(chave, referencias);
        }

        painel.replaceChildren();

        if (!referencias.length) {
            const vazio = document.createElement("p");
            vazio.textContent = "Nenhuma referência encontrada.";
            painel.appendChild(vazio);
            return true;
        }

        for (const registro of referencias) {
            const bloco = document.createElement("div");
            bloco.className = "bible-cross-reference-group";
            const ancora = document.createElement("p");
            ancora.className = "bible-cross-reference-anchor";
            ancora.textContent = registro.source_reference || `${book}.${chapter}.${verse}`;
            const destino = document.createElement("p");
            destino.className = "bible-cross-reference-list";

            if (registro.anchor_text) {
                const textoAncora = document.createElement("span");
                textoAncora.className = "bible-cross-reference-anchor-text";
                textoAncora.textContent = `Trecho relacionado: ${registro.anchor_text} `;
                bloco.appendChild(textoAncora);
            }

            await renderizarReferenciasNavegaveis(destino, registro.target_reference);
            bloco.append(ancora, destino);
            if (registro.explanation) {
                const explicacao = document.createElement("p");
                explicacao.textContent = registro.explanation;
                bloco.appendChild(explicacao);
            }
            if (registro.source_name) {
                const fonte = document.createElement("small");
                fonte.textContent = registro.source_name;
                bloco.appendChild(fonte);
            }
            painel.appendChild(bloco);
        }

        return true;

    } catch (error) {
        console.error("Erro ao carregar referências cruzadas:", error);
        painel.replaceChildren();

        const erro = document.createElement("p");
        erro.textContent =
            "Não foi possível carregar as referências. Tente novamente.";

        painel.appendChild(erro);
        return false;
    }
}


function prepararReferenciasCruzadas(conteudo, book, chapter) {
    const marcadores = conteudo.querySelectorAll(".yv-v[v]");

    marcadores.forEach(marcador => {
        const verse = Number(marcador.getAttribute("v"));

        if (!Number.isInteger(verse) || verse < 1) return;
        if (marcador.dataset.referencesReady === "true") return;

        marcador.dataset.referencesReady = "true";

        const botao = document.createElement("button");
        botao.type = "button";
        botao.className = "bible-cross-reference-toggle";
        botao.textContent = "rc";
        botao.setAttribute("aria-expanded", "false");

        const painel = document.createElement("div");
        painel.className = "bible-cross-reference-panel";
        painel.hidden = true;

        const rotulo = marcador.nextElementSibling;
        const pontoInsercao = rotulo?.classList.contains("yv-vlbl")
            ? rotulo
            : marcador;

        pontoInsercao.insertAdjacentElement("afterend", botao);
        botao.insertAdjacentElement("afterend", painel);

        botao.addEventListener("click", async () => {
            const aberto = !painel.hidden;

            painel.hidden = aberto;
            botao.setAttribute("aria-expanded", String(!aberto));

            if (aberto || painel.dataset.loaded === "true") return;

            botao.disabled = true;

            const carregou = await carregarReferenciasVersiculo(
                book,
                chapter,
                verse,
                painel
            );

            if (carregou) {
                painel.dataset.loaded = "true";
            }

            botao.disabled = false;
        });
    });
}

async function abrirReferenciaCruzada(referencia) {
    if (
        !bibleIndex?.books?.length ||
        !referencia?.book ||
        !Number.isInteger(Number(referencia.chapter)) ||
        !Number.isInteger(Number(referencia.verse))
    ) {
        return;
    }

    const indiceLivro = bibleIndex.books.findIndex(
        livro => livro.id === referencia.book
    );

    if (indiceLivro < 0) return;

    const livro = bibleIndex.books[indiceLivro];
    const capitulo = livro.chapters.find(
        item =>
            Number(item.passage_id.split(".")[1]) ===
            Number(referencia.chapter)
    );

    if (!capitulo) return;

    // Atualiza o livro selecionado sem carregar automaticamente
    // o primeiro capítulo.
    bibleLivroSelecionado = indiceLivro;
    bibleCapituloSelecionado = livro.chapters.indexOf(capitulo);

    const livroSelect = document.getElementById(
        "bible-book-select"
    );

    const capituloSelect = document.getElementById(
        "bible-chapter-select"
    );

    livroSelect.value = livro.id;
    capituloSelect.replaceChildren();

    livro.chapters.forEach(item => {
        const opcao = document.createElement("option");
        opcao.value = item.passage_id;
        opcao.textContent = item.title;
        capituloSelect.appendChild(opcao);
    });

    capituloSelect.value = capitulo.passage_id;
    capituloSelect.disabled = false;

    atualizarNavegacaoBiblia();

    // Carrega o capítulo e solicita o destaque do versículo.
    await carregarCapituloBiblia(
        capitulo.passage_id,
        Number(referencia.verse)
    );
}



async function carregarCapituloBiblia(
    passageId,
    versiculoDestino = null
) {
    const status = document.getElementById("bible-status");
    const leitura = document.getElementById("bible-reading");
    const titulo = document.getElementById("bible-passage-title");
    const conteudo = document.getElementById("bible-passage-content");
    const atribuicao = document.getElementById("bible-attribution");

    const livro = bibleIndex.books[bibleLivroSelecionado];

    if (!livro) return;

    const indiceCapitulo = livro.chapters.findIndex(
        capitulo => capitulo.passage_id === passageId
    );

    if (indiceCapitulo < 0) return;

    bibleCapituloSelecionado = indiceCapitulo;

    const requisicaoId = ++bibleRequisicaoAtual;

    status.hidden = false;
    status.textContent = "Preparando o capítulo...";
    leitura.hidden = true;

    atualizarNavegacaoBiblia();

    try {
        const resultado = await requisicao("get-bible-passage", {
            passageId
        });

        if (requisicaoId !== bibleRequisicaoAtual) return;

        if (
            !resultado?.success ||
            !resultado.passage?.content ||
            !resultado.attribution
        ) {
            throw new Error("Não foi possível carregar o capítulo.");
        }


        carregarEstilosYouVersion(resultado.stylesheets);

        titulo.textContent =
            resultado.passage.reference ||
            `${livro.title} ${livro.chapters[indiceCapitulo].title}`;

        const linkYouVersion = document.getElementById("bible-youversion-link");
        if (linkYouVersion) {
            linkYouVersion.href = `https://www.bible.com/pt/bible/129/${encodeURIComponent(passageId)}.NVI`;
        }

        Object.entries(resultado.containerAttributes || {}).forEach(
            ([nome, valor]) => {
                conteudo.setAttribute(nome, valor);
            }
        );

        conteudo.innerHTML = resultado.passage.content;
        const numeroCapitulo = Number(passageId.split(".")[1]);

        prepararReferenciasCruzadas(
            conteudo,
            livro.id,
            numeroCapitulo
        );

        atribuicao.textContent = resultado.attribution;

        status.hidden = true;
        leitura.hidden = false;

        document.getElementById("bible-chapter-select").value = passageId;

        atualizarNavegacaoBiblia();

        if (Number.isInteger(versiculoDestino) && versiculoDestino > 0) {
            requestAnimationFrame(() => {
                const marcador = conteudo.querySelector(
                    `.yv-v[v="${versiculoDestino}"]`
                );

                if (!marcador) return;

                marcador.classList.add("bible-cross-reference-target");

                marcador.scrollIntoView({
                    behavior: "smooth",
                    block: "center"
                });

                setTimeout(() => {
                    marcador.classList.remove(
                        "bible-cross-reference-target"
                    );
                }, 2500);
            });
        }

    } catch (error) {
        if (requisicaoId !== bibleRequisicaoAtual) return;

        console.error("Erro ao carregar capítulo:", error);

        status.hidden = false;
        status.textContent =
            "Não foi possível carregar este capítulo. Tente selecioná-lo novamente.";

        leitura.hidden = true;
    }
}



function navegarCapituloBiblia(direcao) {
    if (!bibleIndex?.books?.length) return;

    let novoLivro = bibleLivroSelecionado;
    let novoCapitulo = bibleCapituloSelecionado + direcao;

    const livroAtual = bibleIndex.books[novoLivro];

    if (novoCapitulo < 0) {
        novoLivro--;

        if (novoLivro < 0) return;

        const livroAnterior = bibleIndex.books[novoLivro];
        novoCapitulo = (livroAnterior.chapters || []).length - 1;

    } else if (novoCapitulo >= livroAtual.chapters.length) {
        novoLivro++;

        if (novoLivro >= bibleIndex.books.length) return;

        novoCapitulo = 0;
    }

    const livroDestino = bibleIndex.books[novoLivro];
    const capituloDestino = livroDestino.chapters?.[novoCapitulo];

    if (!capituloDestino) return;

    if (novoLivro !== bibleLivroSelecionado) {
        selecionarLivro(livroDestino.id);
    }

    const capituloSelect = document.getElementById("bible-chapter-select");

    capituloSelect.value = capituloDestino.passage_id;

    carregarCapituloBiblia(capituloDestino.passage_id);
}


function atualizarNavegacaoBiblia() {
    const anterior = document.getElementById("bible-previous-button");
    const proximo = document.getElementById("bible-next-button");

    if (!bibleIndex?.books?.length) {
        anterior.disabled = true;
        proximo.disabled = true;
        return;
    }

    const livro = bibleIndex.books[bibleLivroSelecionado];

    anterior.disabled =
        bibleLivroSelecionado === 0 &&
        bibleCapituloSelecionado === 0;

    proximo.disabled =
        bibleLivroSelecionado === bibleIndex.books.length - 1 &&
        bibleCapituloSelecionado === livro.chapters.length - 1;
}


function obterLivrosParaEstudo() {
    return bibleIndex?.books || [];
}


function criarReferenciaVazia() {
    return {
        book: "",
        chapter: 1,
        start_verse: 1,
        end_verse: 1
    };
}


function renderizarReferenciasEstudo() {
    const lista = document.getElementById("study-reference-list");
    const botaoAdicionar = document.getElementById("study-add-reference");

    if (!lista) return;

    const tipo = document.querySelector(
        'input[name="study_type"]:checked'
    )?.value || "passage";

    lista.replaceChildren();

    referenciasEstudo.forEach((referencia, indice) => {
        const bloco = document.createElement("div");
        bloco.className = "study-reference-card";

        const cabecalho = document.createElement("div");
        cabecalho.className = "study-reference-card-header";

        const titulo = document.createElement("strong");
        titulo.textContent = `Referência ${indice + 1}`;

        cabecalho.appendChild(titulo);

        if (tipo === "connection" && referenciasEstudo.length > 1) {
            const remover = document.createElement("button");
            remover.type = "button";
            remover.className = "study-reference-remove";
            remover.textContent = "Remover";

            remover.addEventListener("click", () => {
                referenciasEstudo.splice(indice, 1);
                renderizarReferenciasEstudo();
            });

            cabecalho.appendChild(remover);
        }

        const campos = document.createElement("div");
        campos.className = "study-reference-fields";

        // LIVRO
        const campoLivro = document.createElement("div");
        campoLivro.className = "study-reference-field";

        const labelLivro = document.createElement("label");
        labelLivro.textContent = "Livro";

        const selectLivro = document.createElement("select");
        selectLivro.className = "study-reference-book";

        const opcaoInicial = document.createElement("option");
        opcaoInicial.value = "";
        opcaoInicial.textContent = "Selecione um livro";
        selectLivro.appendChild(opcaoInicial);

        obterLivrosParaEstudo().forEach(livro => {
            const opcao = document.createElement("option");
            opcao.value = livro.id;
            opcao.textContent = livro.title;
            selectLivro.appendChild(opcao);
        });

        selectLivro.value = referencia.book;

        selectLivro.addEventListener("change", () => {
            referencia.book = selectLivro.value;
            referencia.chapter = 1;
            referencia.start_verse = 1;
            referencia.end_verse = 1;
            renderizarReferenciasEstudo();
        });

        labelLivro.appendChild(selectLivro);
        campoLivro.appendChild(labelLivro);

        // CAPÍTULO
        const campoCapitulo = document.createElement("div");
        campoCapitulo.className = "study-reference-field";

        const labelCapitulo = document.createElement("label");
        labelCapitulo.textContent = "Capítulo";

        const selectCapitulo = document.createElement("select");
        selectCapitulo.className = "study-reference-chapter";

        const livroSelecionado = obterLivrosParaEstudo().find(
            livro => livro.id === referencia.book
        );

        (livroSelecionado?.chapters || []).forEach((capitulo, index) => {
            const opcao = document.createElement("option");
            opcao.value = String(index + 1);
            opcao.textContent = capitulo.title;
            selectCapitulo.appendChild(opcao);
        });

        selectCapitulo.disabled = !livroSelecionado;

        if (livroSelecionado) {
            selectCapitulo.value = String(referencia.chapter);
        }

        selectCapitulo.addEventListener("change", () => {
            referencia.chapter = Number(selectCapitulo.value);
            referencia.start_verse = 1;
            referencia.end_verse = 1;
        });

        labelCapitulo.appendChild(selectCapitulo);
        campoCapitulo.appendChild(labelCapitulo);

        // VERSÍCULO INICIAL
        const campoInicial = document.createElement("div");
        campoInicial.className = "study-reference-field";

        const labelInicial = document.createElement("label");
        labelInicial.textContent = "Versículo inicial";

        const inputInicial = document.createElement("input");
        inputInicial.type = "number";
        inputInicial.min = "1";
        inputInicial.step = "1";
        inputInicial.value = referencia.start_verse;

        inputInicial.addEventListener("change", () => {
            const valor = Math.max(1, Number(inputInicial.value) || 1);

            referencia.start_verse = valor;

            if (referencia.end_verse < valor) {
                referencia.end_verse = valor;
            }

            renderizarReferenciasEstudo();
        });

        labelInicial.appendChild(inputInicial);
        campoInicial.appendChild(labelInicial);

        // VERSÍCULO FINAL
        const campoFinal = document.createElement("div");
        campoFinal.className = "study-reference-field";

        const labelFinal = document.createElement("label");
        labelFinal.textContent = "Versículo final";

        const inputFinal = document.createElement("input");
        inputFinal.type = "number";
        inputFinal.min = String(referencia.start_verse);
        inputFinal.step = "1";
        inputFinal.value = referencia.end_verse;

        inputFinal.addEventListener("change", () => {
            const valor = Math.max(
                referencia.start_verse,
                Number(inputFinal.value) || referencia.start_verse
            );

            referencia.end_verse = valor;
            renderizarReferenciasEstudo();
        });

        labelFinal.appendChild(inputFinal);
        campoFinal.appendChild(labelFinal);

        campos.append(
            campoLivro,
            campoCapitulo,
            campoInicial,
            campoFinal
        );

        bloco.append(cabecalho, campos);
        lista.appendChild(bloco);
    });

    if (botaoAdicionar) {
        botaoAdicionar.hidden = tipo !== "connection";
    }
}


function configurarReferenciasEstudo() {
    const tipoEstudo = document.querySelectorAll(
        'input[name="study_type"]'
    );

    const botaoAdicionar = document.getElementById(
        "study-add-reference"
    );

    
    tipoEstudo.forEach(radio => {
        radio.addEventListener("change", () => {
            const tipo = document.querySelector(
                'input[name="study_type"]:checked'
            )?.value;

            if (tipo === "passage") {
                referenciasEstudo = [referenciasEstudo[0] || criarReferenciaVazia()];
            } else if (referenciasEstudo.length < 2) {
                referenciasEstudo.push(criarReferenciaVazia());
            }

            renderizarReferenciasEstudo();
        });
    });

    botaoAdicionar?.addEventListener("click", () => {
        referenciasEstudo.push(criarReferenciaVazia());
        renderizarReferenciasEstudo();
    });

    referenciasEstudo = [criarReferenciaVazia()];
    renderizarReferenciasEstudo();

}



// ==========================================
// CONEXÕES BÍBLICAS — BIBLIOTECA E ACERVO PESSOAL
// ==========================================

let referenciasPessoais = [];
let referenciaPessoalEditandoId = null;
let conexoesConfiguradas = false;
let referenciasPessoaisCarregando = false;

function obterLivroBiblico(id) {
    return bibleIndex?.books?.find(livro => livro.id === id);
}

function nomePassagem(bookId, chapter, verse) {
    const livro = obterLivroBiblico(bookId);
    return `${livro?.title || bookId} ${chapter}:${verse}`;
}

function criarOpcaoSelect(valor, texto) {
    const opcao = document.createElement("option");
    opcao.value = String(valor);
    opcao.textContent = texto;
    return opcao;
}

function preencherSelectLivros(select, selecionado = "") {
    if (!select || !bibleIndex?.books) return;

    select.replaceChildren(criarOpcaoSelect("", "Selecione um livro"));

    bibleIndex.books.forEach(livro => {
        select.appendChild(criarOpcaoSelect(livro.id, livro.title));
    });

    // O HTML inicia alguns campos desabilitados enquanto o índice carrega.
    // Após preencher a lista, o seletor precisa ser reativado.
    select.disabled = bibleIndex.books.length === 0;
    select.value = selecionado || "";
}

function preencherSelectCapitulos(select, bookId, selecionado = 1) {
    if (!select) return;
    select.replaceChildren();
    const livro = obterLivroBiblico(bookId);
    (livro?.chapters || []).forEach((capitulo, indice) => {
        const numero = indice + 1;
        select.appendChild(criarOpcaoSelect(numero, capitulo.title || `Capítulo ${numero}`));
    });
    select.disabled = !livro?.chapters?.length;
    if (livro?.chapters?.length) {
        select.value = String(Math.min(Math.max(1, Number(selecionado) || 1), livro.chapters.length));
    }
}

function configurarSelectReferencia(prefixo) {
    const livro = document.getElementById(`${prefixo}-book`);
    const capitulo = document.getElementById(`${prefixo}-chapter`);
    if (!livro || !capitulo || livro.dataset.configurado === "true") return;
    preencherSelectLivros(livro);
    livro.addEventListener("change", () => preencherSelectCapitulos(capitulo, livro.value, 1));
    livro.dataset.configurado = "true";
    if (livro.value) preencherSelectCapitulos(capitulo, livro.value);
}

function configurarAbasConexoes() {
    if (conexoesConfiguradas) return;
    const abas = [
        { button: document.getElementById("connections-tab-library"), panel: document.getElementById("connections-library") },
        { button: document.getElementById("connections-tab-personal"), panel: document.getElementById("connections-personal") }
    ];
    abas.forEach((aba, indice) => {
        aba.button?.addEventListener("click", () => {
            abas.forEach((item, i) => {
                const ativo = i === indice;
                item.button?.classList.toggle("active", ativo);
                item.button?.setAttribute("aria-selected", String(ativo));
                if (item.panel) item.panel.hidden = !ativo;
            });
            if (indice === 1) carregarReferenciasPessoais();
        });
    });

    document.getElementById("cross-search-button")?.addEventListener("click", consultarBibliotecaReferencias);
    document.getElementById("cross-book")?.addEventListener("change", evento => {
        preencherSelectCapitulos(document.getElementById("cross-chapter"), evento.target.value, 1);
    });
    document.getElementById("personal-reference-create")?.addEventListener("click", () => abrirModalReferenciaPessoal());
    document.getElementById("personal-reference-close")?.addEventListener("click", fecharModalReferenciaPessoal);
    document.getElementById("personal-reference-cancel")?.addEventListener("click", fecharModalReferenciaPessoal);
    document.getElementById("personal-reference-modal")?.addEventListener("click", evento => {
        if (evento.target.id === "personal-reference-modal") fecharModalReferenciaPessoal();
    });
    document.getElementById("personal-reference-form")?.addEventListener("submit", salvarReferenciaPessoal);
    document.getElementById("personal-reference-search")?.addEventListener("input", renderizarReferenciasPessoais);
    document.getElementById("personal-reference-filter")?.addEventListener("change", renderizarReferenciasPessoais);
    conexoesConfiguradas = true;
}

async function iniciarConexoesBiblicas() {
    configurarAbasConexoes();
    const status = document.getElementById("cross-status");
    const carregou = await carregarIndiceBiblia();
    if (!carregou || !bibleIndex?.books?.length) {
        if (status) status.textContent = "Não foi possível preparar os livros bíblicos. Tente novamente.";
        return;
    }

    const livro = document.getElementById("cross-book");
    const capitulo = document.getElementById("cross-chapter");
    if (livro && !livro.dataset.preenchido) {
        preencherSelectLivros(livro, bibleIndex.books[0]?.id);
        livro.dataset.preenchido = "true";
        preencherSelectCapitulos(capitulo, livro.value, 1);
        document.getElementById("cross-search-button").disabled = false;
        preencherSelectLivros(document.getElementById("personal-source-book"));
        preencherSelectLivros(document.getElementById("personal-related-book"));
        ["personal-source", "personal-related"].forEach(prefixo => {
            const book = document.getElementById(`${prefixo}-book`);
            const chapter = document.getElementById(`${prefixo}-chapter`);
            book?.addEventListener("change", () => preencherSelectCapitulos(chapter, book.value, 1));
        });
    }
    if (status && !status.dataset.ready) {
        status.textContent = "Escolha um livro, capítulo e versículo para consultar a biblioteca.";
        status.dataset.ready = "true";
    }
}

async function consultarBibliotecaReferencias() {
    const book = document.getElementById("cross-book")?.value;
    const chapter = Number(document.getElementById("cross-chapter")?.value);
    const verse = Number(document.getElementById("cross-verse")?.value);
    const status = document.getElementById("cross-status");
    const results = document.getElementById("cross-results");
    const button = document.getElementById("cross-search-button");
    if (!book || !Number.isInteger(chapter) || chapter < 1 || !Number.isInteger(verse) || verse < 1) {
        status.textContent = "Selecione uma passagem válida.";
        return;
    }
    button.disabled = true;
    status.hidden = false;
    status.textContent = `Consultando ${nomePassagem(book, chapter, verse)}...`;
    results.replaceChildren();
    try {
        const resultado = await requisicao("get-bible-cross-references", { book, chapter, verse });
        if (!resultado?.success) throw new Error(resultado?.error || "Não foi possível consultar a biblioteca.");
        if (!resultado.references?.length) {
            status.textContent = "Nenhuma referência foi encontrada para esta passagem.";
            return;
        }
        status.textContent = `${resultado.references.length} registro(s) encontrado(s) para ${nomePassagem(book, chapter, verse)}.`;
        for (const registro of resultado.references) {
            const card = document.createElement("article");
            card.className = "cross-reference-card";
            const anchor = document.createElement("h3");
            anchor.textContent = registro.source_reference || nomePassagem(book, chapter, verse);
            card.appendChild(anchor);
            const target = document.createElement("p");
            target.className = "cross-reference-group bible-cross-reference-list";
            await renderizarReferenciasNavegaveis(target, registro.target_reference);
            card.appendChild(target);
            if (registro.explanation) {
                const explanation = document.createElement("p");
                explanation.textContent = registro.explanation;
                card.appendChild(explanation);
            }
            if (registro.source_name) {
                const source = document.createElement("p");
                source.className = "cross-reference-source";
                source.textContent = registro.source_name;
                card.appendChild(source);
            }
            results.appendChild(card);
        }
    } catch (error) {
        status.textContent = error.message || "Ocorreu um erro ao consultar as referências.";
    } finally {
        button.disabled = false;
    }
}

async function carregarReferenciasPessoais() {
    if (referenciasPessoaisCarregando) return;
    const status = document.getElementById("personal-reference-status");
    referenciasPessoaisCarregando = true;
    status.hidden = false;
    status.textContent = "Carregando nossos registros...";
    try {
        const resultado = await requisicao("list-personal-cross-references");
        if (!resultado?.success || !Array.isArray(resultado.references)) {
            throw new Error(resultado?.error || "Não foi possível carregar os registros.");
        }
        referenciasPessoais = resultado.references;
        atualizarFiltroTiposPessoais();
        renderizarReferenciasPessoais();
        status.textContent = referenciasPessoais.length
            ? `${referenciasPessoais.length} referência(s) pessoal(is).`
            : "Ainda não há referências pessoais. Criem o primeiro registro.";
    } catch (error) {
        status.textContent = error.message || "Não foi possível carregar os registros.";
    } finally {
        referenciasPessoaisCarregando = false;
    }
}

function atualizarFiltroTiposPessoais() {
    const select = document.getElementById("personal-reference-filter");
    if (!select) return;
    const atual = select.value;
    const tipos = [...new Set(referenciasPessoais.map(ref => ref.relationship_type).filter(Boolean))].sort();
    select.replaceChildren(criarOpcaoSelect("", "Todos os tipos"));
    tipos.forEach(tipo => select.appendChild(criarOpcaoSelect(tipo, tipo)));
    select.value = tipos.includes(atual) ? atual : "";
}

function renderizarReferenciasPessoais() {
    const lista = document.getElementById("personal-reference-list");
    const status = document.getElementById("personal-reference-status");
    if (!lista) return;
    const termo = (document.getElementById("personal-reference-search")?.value || "").trim().toLocaleLowerCase("pt-BR");
    const tipo = document.getElementById("personal-reference-filter")?.value || "";
    const filtradas = referenciasPessoais.filter(ref => {
        const texto = [
            nomePassagem(ref.source_book_id, ref.source_chapter, ref.source_verse),
            nomePassagem(ref.related_book_id, ref.related_chapter, ref.related_verse),
            ref.title, ref.relationship_type, ref.explanation, ref.personal_notes,
            ...(Array.isArray(ref.tags) ? ref.tags : [])
        ].join(" ").toLocaleLowerCase("pt-BR");
        return (!termo || texto.includes(termo)) && (!tipo || ref.relationship_type === tipo);
    });
    lista.replaceChildren();
    if (!filtradas.length) {
        const vazio = document.createElement("p");
        vazio.className = "connections-empty";
        vazio.textContent = referenciasPessoais.length
            ? "Nenhum registro corresponde à busca."
            : "Suas referências pessoais aparecerão aqui.";
        lista.appendChild(vazio);
        return;
    }
    filtradas.forEach(ref => {
        const card = document.createElement("article");
        card.className = "personal-reference-card";
        const title = document.createElement("h3");
        title.textContent = ref.title || `${nomePassagem(ref.source_book_id, ref.source_chapter, ref.source_verse)} ↔ ${nomePassagem(ref.related_book_id, ref.related_chapter, ref.related_verse)}`;
        const type = document.createElement("span");
        type.className = "personal-reference-type";
        type.textContent = ref.relationship_type;
        const passages = document.createElement("div");
        passages.className = "personal-reference-passages";
        [ 
            {book:ref.source_book_id,chapter:ref.source_chapter,verse:ref.source_verse},
            {book:ref.related_book_id,chapter:ref.related_chapter,verse:ref.related_verse}
        ].forEach((passage, index) => {
            if (index) passages.appendChild(document.createTextNode(" ↔ "));
            const link = document.createElement("button");
            link.type = "button";
            link.className = "connections-passage-link";
            link.textContent = nomePassagem(passage.book, passage.chapter, passage.verse);
            link.addEventListener("click", async () => {
                await carregarIndiceBiblia();
                navegarPara("biblia");
                await abrirReferenciaCruzada(passage);
            });
            passages.appendChild(link);
        });
        card.append(title, type, passages);
        if (ref.explanation) {
            const explanation = document.createElement("p");
            explanation.textContent = ref.explanation;
            card.appendChild(explanation);
        }
        if (ref.personal_notes) {
            const notes = document.createElement("p");
            notes.className = "personal-reference-notes";
            notes.textContent = `Anotações: ${ref.personal_notes}`;
            card.appendChild(notes);
        }
        if (ref.tags?.length) {
            const tags = document.createElement("p");
            tags.className = "personal-reference-tags";
            tags.textContent = ref.tags.map(tag => `#${tag}`).join(" ");
            card.appendChild(tags);
        }
        const actions = document.createElement("div");
        actions.className = "personal-reference-actions";
        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "connections-secondary-button";
        edit.textContent = "Editar";
        edit.addEventListener("click", () => abrirModalReferenciaPessoal(ref));
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "connections-danger-button";
        remove.textContent = "Excluir";
        remove.addEventListener("click", () => excluirReferenciaPessoal(ref.id));
        actions.append(edit, remove);
        card.appendChild(actions);
        lista.appendChild(card);
    });
    if (status && !status.hidden && referenciasPessoais.length) {
        status.textContent = `${filtradas.length} de ${referenciasPessoais.length} referência(s).`;
    }
}

function abrirModalReferenciaPessoal(referencia = null) {
    const modal = document.getElementById("personal-reference-modal");
    const form = document.getElementById("personal-reference-form");
    if (!modal || !form || modal.open || !bibleIndex?.books?.length) return;
    referenciaPessoalEditandoId = referencia?.id || null;
    form.reset();
    const fields = [
        ["source", referencia?.source_book_id, referencia?.source_chapter],
        ["related", referencia?.related_book_id, referencia?.related_chapter]
    ];
    fields.forEach(([prefixo, bookId, chapterNo]) => {
        const book = document.getElementById(`personal-${prefixo}-book`);
        const chapter = document.getElementById(`personal-${prefixo}-chapter`);
        preencherSelectLivros(book, bookId || bibleIndex.books[0].id);
        preencherSelectCapitulos(chapter, book.value, chapterNo || 1);
    });
    document.getElementById("personal-source-verse").value = referencia?.source_verse || 1;
    document.getElementById("personal-related-verse").value = referencia?.related_verse || 1;
    document.getElementById("personal-reference-title").value = referencia?.title || "";
    document.getElementById("personal-reference-type").value = referencia?.relationship_type || "";
    document.getElementById("personal-reference-explanation").value = referencia?.explanation || "";
    document.getElementById("personal-reference-notes").value = referencia?.personal_notes || "";
    document.getElementById("personal-reference-tags").value = (referencia?.tags || []).join(", ");
    document.getElementById("personal-reference-modal-title").textContent = referencia ? "Editar referência" : "Nova referência";
    document.getElementById("personal-reference-save").textContent = referencia ? "Salvar alterações" : "Salvar referência";
    const status = document.getElementById("personal-reference-form-status");
    status.hidden = true;
    status.textContent = "";
    modal.showModal();
}

function fecharModalReferenciaPessoal() {
    const modal = document.getElementById("personal-reference-modal");
    const save = document.getElementById("personal-reference-save");
    if (modal?.open && !save?.disabled) modal.close();
}

async function salvarReferenciaPessoal(evento) {
    evento.preventDefault();
    const save = document.getElementById("personal-reference-save");
    const status = document.getElementById("personal-reference-form-status");
    if (save.disabled) return;
    const reference = {
        source_book_id: document.getElementById("personal-source-book").value,
        source_chapter: Number(document.getElementById("personal-source-chapter").value),
        source_verse: Number(document.getElementById("personal-source-verse").value),
        related_book_id: document.getElementById("personal-related-book").value,
        related_chapter: Number(document.getElementById("personal-related-chapter").value),
        related_verse: Number(document.getElementById("personal-related-verse").value),
        title: document.getElementById("personal-reference-title").value.trim(),
        relationship_type: document.getElementById("personal-reference-type").value.trim(),
        explanation: document.getElementById("personal-reference-explanation").value.trim(),
        personal_notes: document.getElementById("personal-reference-notes").value.trim(),
        tags: document.getElementById("personal-reference-tags").value.split(",").map(tag => tag.trim()).filter(Boolean)
    };
    if (!reference.source_book_id || !reference.related_book_id || !reference.relationship_type ||
        !Number.isInteger(reference.source_chapter) || !Number.isInteger(reference.source_verse) ||
        !Number.isInteger(reference.related_chapter) || !Number.isInteger(reference.related_verse) ||
        reference.source_chapter < 1 || reference.source_verse < 1 ||
        reference.related_chapter < 1 || reference.related_verse < 1) {
        status.textContent = "Preencha as duas passagens e o tipo de conexão com valores válidos.";
        status.hidden = false;
        return;
    }
    save.disabled = true;
    status.hidden = true;
    try {
        const action = referenciaPessoalEditandoId ? "update-personal-cross-reference" : "create-personal-cross-reference";
        const payload = referenciaPessoalEditandoId
            ? { id: referenciaPessoalEditandoId, reference }
            : { reference };
        const resultado = await requisicao(action, payload);
        if (!resultado?.success) throw new Error(resultado?.error || "Não foi possível salvar a referência.");
        document.getElementById("personal-reference-modal").close();
        referenciaPessoalEditandoId = null;
        await carregarReferenciasPessoais();
    } catch (error) {
        status.textContent = error.message || "Não foi possível salvar a referência.";
        status.hidden = false;
    } finally {
        save.disabled = false;
    }
}

async function excluirReferenciaPessoal(id) {
    if (!id || !confirm("Excluir esta referência pessoal? Essa ação não poderá ser desfeita.")) return;
    const status = document.getElementById("personal-reference-status");
    try {
        const resultado = await requisicao("delete-personal-cross-reference", { id });
        if (!resultado?.success) throw new Error(resultado?.error || "Não foi possível excluir a referência.");
        await carregarReferenciasPessoais();
    } catch (error) {
        status.textContent = error.message || "Não foi possível excluir a referência.";
    }
}


/* =========================================
   FASE 7 — COMPARTILHANDO A PALAVRA
   Navegação e biblioteca inicial de temas.
========================================= */

const categoriasPregacao = [
    { id: "emocional", nome: "Vida emocional" },
    { id: "relacionamentos", nome: "Relacionamentos" },
    { id: "espiritual", nome: "Vida espiritual" },
    { id: "sociedade", nome: "Sociedade e comportamento" },
    { id: "existencia", nome: "Propósito e existência" }
];

const temasPregacao = [
    // VIDA EMOCIONAL
    {
        titulo: "Ansiedade e confiança em Deus",
        categoria: "emocional",
        descricao: "A relação entre preocupações humanas, confiança e cuidado divino.",
        passagem: "Mateus 6:25-34",
        abordagem: "Investigar o ensino de Jesus sobre preocupações, prioridades e confiança no cuidado do Pai."
    },
    {
        titulo: "Solidão e pertencimento",
        categoria: "emocional",
        descricao: "A necessidade humana de pertencimento e comunhão.",
        passagem: "Salmos 68:5-6",
        abordagem: "Estudar o cuidado de Deus com os que estão sós e a importância da comunidade."
    },
    {
        titulo: "Medo do futuro",
        categoria: "emocional",
        descricao: "Como lidar com as incertezas sem perder a confiança.",
        passagem: "Provérbios 3:5-6",
        abordagem: "Refletir sobre confiança, direção e limites do conhecimento humano."
    },
    {
        titulo: "Sofrimento e esperança",
        categoria: "emocional",
        descricao: "A esperança bíblica diante das dificuldades da vida.",
        passagem: "Romanos 5:1-5",
        abordagem: "Analisar a relação entre tribulação, perseverança, caráter e esperança."
    },
    {
        titulo: "Frustração e expectativas",
        categoria: "emocional",
        descricao: "Lidar com expectativas não correspondidas.",
        passagem: "Provérbios 16:1-9",
        abordagem: "Investigar a relação entre planejamento humano e soberania divina."
    },
    {
        titulo: "Perdão e ressentimento",
        categoria: "emocional",
        descricao: "O significado do perdão nas relações humanas.",
        passagem: "Efésios 4:31-32",
        abordagem: "Estudar o chamado bíblico ao perdão e sua relação com a misericórdia."
    },

    // RELACIONAMENTOS
    {
        titulo: "Amor e responsabilidade",
        categoria: "relacionamentos",
        descricao: "O amor como atitude que envolve cuidado e responsabilidade.",
        passagem: "1 Coríntios 13:4-7",
        abordagem: "Examinar as características do amor apresentadas por Paulo."
    },
    {
        titulo: "Casamento e compromisso",
        categoria: "relacionamentos",
        descricao: "Aliança, compromisso e responsabilidade no casamento.",
        passagem: "Efésios 5:21-33",
        abordagem: "Considerar o contexto do texto e os princípios de amor e serviço mútuo."
    },
    {
        titulo: "Família e educação dos filhos",
        categoria: "relacionamentos",
        descricao: "Responsabilidade familiar e formação de valores.",
        passagem: "Deuteronômio 6:4-9",
        abordagem: "Estudar a transmissão da fé e dos ensinamentos no ambiente familiar."
    },
    {
        titulo: "Amizades e influência",
        categoria: "relacionamentos",
        descricao: "Como as relações influenciam escolhas e comportamentos.",
        passagem: "Provérbios 13:20",
        abordagem: "Investigar a sabedoria bíblica sobre companhias e influência."
    },
    {
        titulo: "Conflitos e reconciliação",
        categoria: "relacionamentos",
        descricao: "Princípios bíblicos para lidar com conflitos.",
        passagem: "Mateus 18:15-20",
        abordagem: "Analisar as orientações de Jesus para tratar conflitos entre irmãos."
    },
    {
        titulo: "Julgamento e misericórdia",
        categoria: "relacionamentos",
        descricao: "A relação entre discernimento, julgamento e misericórdia.",
        passagem: "Mateus 7:1-5",
        abordagem: "Examinar o contexto do ensino de Jesus sobre julgar o próximo."
    },

    // VIDA ESPIRITUAL
    {
        titulo: "Fé em tempos difíceis",
        categoria: "espiritual",
        descricao: "A perseverança da fé diante das adversidades.",
        passagem: "Hebreus 11:1-6",
        abordagem: "Estudar a definição e os exemplos de fé apresentados em Hebreus."
    },
    {
        titulo: "Oração e intimidade com Deus",
        categoria: "espiritual",
        descricao: "A oração como expressão de relacionamento com Deus.",
        passagem: "Mateus 6:5-13",
        abordagem: "Analisar as orientações de Jesus sobre a prática da oração."
    },
    {
        titulo: "Obediência e liberdade",
        categoria: "espiritual",
        descricao: "A relação entre obediência a Deus e liberdade cristã.",
        passagem: "João 8:31-36",
        abordagem: "Investigar o significado da liberdade no ensino de Jesus."
    },
    {
        titulo: "Orgulho e humildade",
        categoria: "espiritual",
        descricao: "A importância da humildade na vida cristã.",
        passagem: "Filipenses 2:1-11",
        abordagem: "Estudar o exemplo de Cristo e o chamado à humildade."
    },
    {
        titulo: "Hipocrisia religiosa",
        categoria: "espiritual",
        descricao: "A diferença entre aparência religiosa e prática sincera.",
        passagem: "Mateus 23:1-12",
        abordagem: "Examinar as críticas de Jesus à incoerência religiosa."
    },
    {
        titulo: "Arrependimento e transformação",
        categoria: "espiritual",
        descricao: "O arrependimento e seus efeitos na vida.",
        passagem: "Atos 3:19",
        abordagem: "Estudar o chamado ao arrependimento no contexto da pregação apostólica."
    },

    // SOCIEDADE E COMPORTAMENTO
    {
        titulo: "Materialismo e consumismo",
        categoria: "sociedade",
        descricao: "A relação entre bens materiais, prioridades e fé.",
        passagem: "Mateus 6:19-21",
        abordagem: "Investigar o ensino de Jesus sobre tesouros e prioridades."
    },
    {
        titulo: "Dinheiro e contentamento",
        categoria: "sociedade",
        descricao: "O uso responsável dos recursos e o contentamento.",
        passagem: "1 Timóteo 6:6-10",
        abordagem: "Analisar o contexto das advertências sobre riqueza e amor ao dinheiro."
    },
    {
        titulo: "Redes sociais e comparação",
        categoria: "sociedade",
        descricao: "A comparação e a busca por aprovação.",
        passagem: "Gálatas 1:10",
        abordagem: "Refletir sobre aprovação humana e fidelidade a Deus."
    },
    {
        titulo: "Busca por reconhecimento",
        categoria: "sociedade",
        descricao: "Motivações pessoais e desejo de reconhecimento.",
        passagem: "Mateus 6:1-4",
        abordagem: "Estudar a orientação de Jesus sobre praticar boas obras sem buscar aplausos."
    },
    {
        titulo: "Ética e honestidade",
        categoria: "sociedade",
        descricao: "Integridade nas escolhas e relações cotidianas.",
        passagem: "Provérbios 11:1",
        abordagem: "Investigar a importância da honestidade na sabedoria bíblica."
    },
    {
        titulo: "Individualismo e solidariedade",
        categoria: "sociedade",
        descricao: "A responsabilidade de cuidar do próximo.",
        passagem: "Filipenses 2:3-4",
        abordagem: "Examinar o chamado à consideração dos interesses dos outros."
    },

    // PROPÓSITO E EXISTÊNCIA
    {
        titulo: "Propósito de vida",
        categoria: "existencia",
        descricao: "O sentido da vida à luz da relação com Deus.",
        passagem: "Efésios 2:10",
        abordagem: "Estudar a relação entre graça, boas obras e vocação cristã."
    },
    {
        titulo: "Identidade e valor humano",
        categoria: "existencia",
        descricao: "A dignidade humana segundo a perspectiva bíblica.",
        passagem: "Gênesis 1:26-27",
        abordagem: "Investigar o significado da humanidade criada à imagem de Deus."
    },
    {
        titulo: "Morte e eternidade",
        categoria: "existencia",
        descricao: "A perspectiva bíblica sobre mortalidade e esperança eterna.",
        passagem: "1 Coríntios 15:20-26",
        abordagem: "Analisar a esperança da ressurreição no argumento de Paulo."
    },
    {
        titulo: "Sofrimento e propósito",
        categoria: "existencia",
        descricao: "Como a Bíblia aborda sofrimento e propósito.",
        passagem: "Romanos 8:28-30",
        abordagem: "Estudar o texto em seu contexto, evitando interpretações simplistas do sofrimento."
    },
    {
        titulo: "Esperança em meio às dificuldades",
        categoria: "existencia",
        descricao: "A esperança cristã diante das circunstâncias difíceis.",
        passagem: "Romanos 15:13",
        abordagem: "Investigar a relação entre esperança, fé e ação do Espírito Santo."
    },
    {
        titulo: "Viver segundo a vontade de Deus",
        categoria: "existencia",
        descricao: "Discernimento e transformação da maneira de viver.",
        passagem: "Romanos 12:1-2",
        abordagem: "Examinar o chamado à renovação da mente e à vida transformada."
    }
];

let categoriaTemaSelecionada = "";


/* Navegação entre as três áreas */

function abrirPainelCompartilhamento(painel) {
    document.querySelectorAll("[data-sharing-panel]").forEach(elemento => {
        elemento.hidden = elemento.dataset.sharingPanel !== painel;
    });

    document.querySelectorAll("[data-sharing-tab]").forEach(botao => {
        const ativo = botao.dataset.sharingTab === painel;

        botao.classList.toggle("active", ativo);

        if (ativo) {
            botao.setAttribute("aria-current", "page");
        } else {
            botao.removeAttribute("aria-current");
        }
    });
}


/* Preenchimento das categorias */

function preencherCategoriasPregacao() {
    const filtros = document.getElementById("sharing-theme-categories");
    const filtroPregacoes = document.getElementById("sharing-sermon-category");
    const campoCategoria = document.getElementById("sharing-sermon-category-input");

    if (!filtros || !filtroPregacoes || !campoCategoria) return;

    filtros.replaceChildren();

    const botaoTodos = document.createElement("button");
    botaoTodos.type = "button";
    botaoTodos.className = "sharing-category-button active";
    botaoTodos.textContent = "Todos";
    botaoTodos.dataset.category = "";

    filtros.appendChild(botaoTodos);

    [filtroPregacoes, campoCategoria].forEach(select => {
        select.replaceChildren();

        const opcaoInicial = document.createElement("option");
        opcaoInicial.value = "";
        opcaoInicial.textContent = select === filtroPregacoes
            ? "Todas as categorias"
            : "Selecione uma categoria";

        select.appendChild(opcaoInicial);
    });

    categoriasPregacao.forEach(categoria => {
        const botao = document.createElement("button");
        botao.type = "button";
        botao.className = "sharing-category-button";
        botao.textContent = categoria.nome;
        botao.dataset.category = categoria.id;

        filtros.appendChild(botao);

        [filtroPregacoes, campoCategoria].forEach(select => {
            const opcao = document.createElement("option");
            opcao.value = categoria.id;
            opcao.textContent = categoria.nome;
            select.appendChild(opcao);
        });
    });
}


/* Renderização dos temas */

function renderizarTemasPregacao() {
    const grid = document.getElementById("sharing-themes-grid");
    const vazio = document.getElementById("sharing-themes-empty");

    if (!grid || !vazio) return;

    grid.replaceChildren();

    const temasFiltrados = temasPregacao.filter(tema => {
        return !categoriaTemaSelecionada ||
            tema.categoria === categoriaTemaSelecionada;
    });

    vazio.hidden = temasFiltrados.length > 0;

    temasFiltrados.forEach(tema => {
        const categoria = categoriasPregacao.find(
            item => item.id === tema.categoria
        );

        const card = document.createElement("article");
        card.className = "sharing-theme-card";

        const categoriaElemento = document.createElement("span");
        categoriaElemento.className = "sharing-theme-category";
        categoriaElemento.textContent = categoria?.nome || "";

        const titulo = document.createElement("h3");
        titulo.textContent = tema.titulo;

        const descricao = document.createElement("p");
        descricao.textContent = tema.descricao;

        const passagem = document.createElement("p");
        passagem.className = "sharing-theme-passage";
        passagem.textContent = tema.passagem;

        const abordagem = document.createElement("p");
        abordagem.className = "sharing-theme-approach";
        abordagem.textContent = tema.abordagem;

        const botao = document.createElement("button");
        botao.type = "button";
        botao.className = "sharing-secondary-button";
        botao.textContent = "Preparar pregação";

        botao.addEventListener("click", () => {
            iniciarPregacaoComTema(tema);
        });

        card.append(
            categoriaElemento,
            titulo,
            descricao,
            passagem,
            abordagem,
            botao
        );

        grid.appendChild(card);
    });
}


/* Iniciar uma pregação a partir de um tema */

function iniciarPregacaoComTema(tema) {
    limparFormularioPregacao();

    metadadosTemaPregacao = {
        descricao: tema.descricao || "",
        abordagem: tema.abordagem || ""
    };

    definirTextoCampoPregacao("sharing-sermon-theme", tema.titulo);
    definirTextoCampoPregacao("sharing-sermon-category-input", tema.categoria);
    definirTextoCampoPregacao("sharing-sermon-main-passage", tema.passagem);
    definirTextoCampoPregacao("sharing-sermon-objective", tema.abordagem);

    abrirPainelCompartilhamento("editor");
}

/* =========================================
   FASE 7 — PREGAÇÕES
   CRUD, pesquisa e vinculação de estudos.
========================================= */

function obterCampoPregacao(id) {
    return document.getElementById(id);
}

function obterTextoCampoPregacao(id) {
    return obterCampoPregacao(id)?.value?.trim() || "";
}

function definirTextoCampoPregacao(id, valor) {
    const campo = obterCampoPregacao(id);
    if (campo) campo.value = valor || "";
}


/* -----------------------------------------
   LIMPAR FORMULÁRIO
----------------------------------------- */

function limparFormularioPregacao() {
    const formulario = obterCampoPregacao("sharing-sermon-form");

    formulario?.reset();

    definirTextoCampoPregacao("sharing-sermon-id", "");

    definirTextoCampoPregacao("sharing-editor-heading", "");

    definirTextoCampoPregacao("sharing-sermon-development", "");

    const titulo = obterCampoPregacao("sharing-editor-heading");
    if (titulo) titulo.textContent = "Nova pregação";

    pregaçãoEmEdicao = null;
    pregaçãoEstudosSelecionados = [];

    metadadosTemaPregacao = {
        descricao: "",
        abordagem: ""
    };

    renderizarEstudosVinculadosPregacao();

    const status = obterCampoPregacao("sharing-sermon-form-status");

    if (status) {
        status.hidden = true;
        status.textContent = "";
    }
}


/* -----------------------------------------
   CARREGAR PREGAÇÕES
----------------------------------------- */

async function carregarPregacoes() {
    const status = obterCampoPregacao("sharing-sermons-status");
    const grid = obterCampoPregacao("sharing-sermons-grid");
    const vazio = obterCampoPregacao("sharing-sermons-empty");

    if (!grid || !status || !vazio || carregandoPregacoes) return;

    carregandoPregacoes = true;

    status.hidden = false;
    status.textContent = "Carregando nossas pregações...";

    grid.replaceChildren();
    vazio.hidden = true;

    try {
        const resultado = await requisicao("sermon-list");

        if (!resultado?.success || !Array.isArray(resultado.sermons)) {
            throw new Error(
                resultado?.error || "Não foi possível carregar as pregações."
            );
        }

        pregações = resultado.sermons;

        renderizarPregacoes();

        status.hidden = true;

    } catch (erro) {
        console.error("Erro ao carregar pregações:", erro);

        status.textContent =
            erro.message || "Não foi possível carregar as pregações.";

        status.hidden = false;

    } finally {
        carregandoPregacoes = false;
    }
}


/* -----------------------------------------
   RENDERIZAR PREGAÇÕES
----------------------------------------- */

function renderizarPregacoes() {
    const grid = obterCampoPregacao("sharing-sermons-grid");
    const vazio = obterCampoPregacao("sharing-sermons-empty");
    const pesquisa = obterTextoCampoPregacao("sharing-sermon-search").toLowerCase();
    const categoria = obterTextoCampoPregacao("sharing-sermon-category");

    if (!grid || !vazio) return;

    grid.replaceChildren();

    const filtradas = pregações.filter(pregacao => {
        const correspondeTitulo = (pregacao.title || "")
            .toLowerCase()
            .includes(pesquisa);

        const correspondeCategoria =
            !categoria || pregacao.category === categoria;

        return correspondeTitulo && correspondeCategoria;
    });

    vazio.hidden = filtradas.length > 0;

    filtradas.forEach(pregacao => {
        const card = document.createElement("article");
        card.className = "sharing-sermon-card";

        const titulo = document.createElement("h3");
        titulo.textContent = pregacao.title || "Pregação sem título";

        const tema = document.createElement("p");
        tema.textContent = pregacao.theme_name || "Tema não informado";

        const passagem = document.createElement("p");
        passagem.textContent = pregacao.main_passage
            ? `Passagem principal: ${pregacao.main_passage}`
            : "Passagem ainda não definida";

        const categoria = document.createElement("span");

        const categoriaEncontrada = categoriasPregacao.find(
            item => item.id === pregacao.category
        );

        categoria.textContent =
            categoriaEncontrada?.nome || "Sem categoria";

        const data = document.createElement("small");
        data.className = "sharing-sermon-card-updated";

        if (pregacao.updated_at) {
            const dataAtualizacao = new Date(pregacao.updated_at);

            data.textContent = Number.isNaN(dataAtualizacao.getTime())
                ? ""
                : `Atualizada em ${dataAtualizacao.toLocaleDateString("pt-BR")}`;
        }

        const conteudo = document.createElement("div");
        conteudo.className = "sharing-sermon-card-content";

        conteudo.append(titulo, tema, passagem, categoria, data);

        const acoes = document.createElement("div");
        acoes.className = "sharing-sermon-card-actions";

        const abrir = document.createElement("button");
        abrir.type = "button";
        abrir.className = "sharing-secondary-button";
        abrir.textContent = "Abrir";
        abrir.setAttribute("aria-label", `Abrir pregação: ${pregacao.title || "sem título"}`);

        abrir.addEventListener("click", () => {
            abrirVisualizacaoPregacao(pregacao.id);
        });

        const editar = document.createElement("button");
        editar.type = "button";
        editar.className = "sharing-secondary-button";
        editar.textContent = "Editar";
        editar.setAttribute("aria-label", `Editar pregação: ${pregacao.title || "sem título"}`);
        editar.addEventListener("click", () => {
            abrirEdicaoPregacao(pregacao.id);
        });

        const excluir = document.createElement("button");
        excluir.type = "button";
        excluir.className = "sharing-secondary-button sharing-delete-button";
        excluir.textContent = "Excluir";
        excluir.setAttribute("aria-label", `Excluir pregação: ${pregacao.title || "sem título"}`);
        excluir.addEventListener("click", () => {
            excluirPregacao(pregacao.id);
        });

        acoes.append(abrir, editar, excluir);
        card.append(conteudo, acoes);
        grid.appendChild(card);
    });
}


/* -----------------------------------------
   EDITAR UMA PREGAÇÃO EXISTENTE
----------------------------------------- */

async function abrirEdicaoPregacao(id) {
    const status = obterCampoPregacao("sharing-sermon-form-status");
    if (!id) return;

    if (status) {
        status.hidden = false;
        status.textContent = "Carregando pregação...";
    }

    try {
        const resultado = await requisicao("sermon-get", { id });
        if (!resultado?.success || !resultado.sermon) {
            throw new Error(resultado?.error || "Não foi possível carregar a pregação para edição.");
        }

        const pregacao = resultado.sermon;
        limparFormularioPregacao();

        const campos = {
            "sharing-sermon-id": pregacao.id,
            "sharing-sermon-title": pregacao.title,
            "sharing-sermon-theme": pregacao.theme_name,
            "sharing-sermon-objective": pregacao.objective,
            "sharing-sermon-category-input": pregacao.category,
            "sharing-sermon-audience": pregacao.audience,
            "sharing-sermon-main-passage": pregacao.main_passage,
            "sharing-sermon-references": pregacao.biblical_references,
            "sharing-sermon-introduction": pregacao.introduction,
            "sharing-sermon-points": pregacao.main_points,
            "sharing-sermon-development": pregacao.development,
            "sharing-sermon-applications": pregacao.applications,
            "sharing-sermon-conclusion": pregacao.conclusion,
            "sharing-sermon-notes": pregacao.personal_notes
        };
        Object.entries(campos).forEach(([campo, valor]) => {
            definirTextoCampoPregacao(campo, valor);
        });

        pregaçãoEmEdicao = pregacao;
        metadadosTemaPregacao = {
            descricao: pregacao.theme_description || "",
            abordagem: pregacao.theme_biblical_approach || ""
        };

        pregaçãoEstudosSelecionados = (Array.isArray(pregacao.studies) ? pregacao.studies : []).map(estudo => ({
            id: estudo.id,
            title: estudo.title || "Estudo sem título",
            study_type: "",
            updated_at: estudo.updated_at || null,
            notebookTitles: []
        }));

        try {
            await carregarEstudosDisponiveisPregacao();
        } catch (erroEstudos) {
            console.warn("Não foi possível atualizar a lista de estudos disponíveis:", erroEstudos);
        }

        renderizarEstudosVinculadosPregacao();
        const heading = obterCampoPregacao("sharing-editor-heading");
        if (heading) heading.textContent = "Editar pregação";
        if (status) status.hidden = true;
        abrirPainelCompartilhamento("editor");
    } catch (erro) {
        console.error("Erro ao carregar pregação para edição:", erro);
        if (status) {
            status.textContent = erro.message || "Não foi possível carregar a pregação.";
            status.hidden = false;
        }
    }
}


/* -----------------------------------------
   ABRIR UMA PREGAÇÃO EXISTENTE
----------------------------------------- */

async function abrirVisualizacaoPregacao(id) {
    const status = obterCampoPregacao("sharing-sermons-status");
    const painel = obterCampoPregacao("sharing-panel-view");
    const conteudo = obterCampoPregacao("sharing-view-content");

    if (!id || !painel || !conteudo) return;

    if (status) {
        status.hidden = false;
        status.textContent = "Carregando pregação...";
    }

    try {
        const resultado = await requisicao("sermon-get", { id });

        if (!resultado?.success || !resultado.sermon) {
            throw new Error(resultado?.error || "Não foi possível abrir a pregação.");
        }

        const pregacao = resultado.sermon;
        const titulo = obterCampoPregacao("sharing-view-title");
        const subtitulo = obterCampoPregacao("sharing-view-subtitle");

        if (titulo) titulo.textContent = pregacao.title || "Pregação sem título";
        if (subtitulo) {
            const categoria = categoriasPregacao.find(item => item.id === pregacao.category);
            subtitulo.textContent = [
                pregacao.theme_name || "Tema não informado",
                categoria?.nome || "Sem categoria",
                pregacao.main_passage || "Passagem não definida"
            ].join(" · ");
        }

        conteudo.replaceChildren();

        const campos = [
            ["Identificação", [
                ["Tema principal", pregacao.theme_name],
                ["Objetivo da mensagem", pregacao.objective],
                ["Categoria", categoriasPregacao.find(item => item.id === pregacao.category)?.nome],
                ["Público-alvo", pregacao.audience]
            ]],
            ["Fundamentação bíblica", [
                ["Passagem bíblica principal", pregacao.main_passage],
                ["Referências complementares", pregacao.biblical_references]
            ]],
            ["Desenvolvimento", [
                ["Introdução", pregacao.introduction],
                ["Pontos principais", pregacao.main_points],
                ["Desenvolvimento", pregacao.development],
                ["Aplicações", pregacao.applications],
                ["Conclusão", pregacao.conclusion]
            ]],
            ["Anotações pessoais", [
                ["Anotações", pregacao.personal_notes]
            ]]
        ];

        campos.forEach(([secaoTitulo, itens]) => {
            const secao = document.createElement("section");
            secao.className = "sharing-view-section";
            const heading = document.createElement("h3");
            heading.textContent = secaoTitulo;
            secao.appendChild(heading);

            let possuiConteudo = false;
            itens.forEach(([rotulo, valor]) => {
                if (valor === null || valor === undefined || String(valor).trim() === "") return;
                possuiConteudo = true;
                const bloco = document.createElement("div");
                bloco.className = "sharing-view-field";
                const label = document.createElement("h4");
                label.textContent = rotulo;
                const texto = document.createElement("p");
                texto.textContent = String(valor);
                bloco.append(label, texto);
                secao.appendChild(bloco);
            });

            if (possuiConteudo) conteudo.appendChild(secao);
        });

        const estudosVinculados = Array.isArray(pregacao.studies) ? pregacao.studies : [];
        if (estudosVinculados.length) {
            const secao = document.createElement("section");
            secao.className = "sharing-view-section";
            const heading = document.createElement("h3");
            heading.textContent = "Estudos vinculados";
            secao.appendChild(heading);
            const lista = document.createElement("ul");
            lista.className = "sharing-view-study-list";
            estudosVinculados.forEach(estudo => {
                const item = document.createElement("li");
                item.textContent = estudo?.title || "Estudo sem título";
                lista.appendChild(item);
            });
            secao.appendChild(lista);
            conteudo.appendChild(secao);
        }

        if (!conteudo.children.length) {
            const vazio = document.createElement("p");
            vazio.className = "sharing-view-empty";
            vazio.textContent = "Esta pregação ainda não possui conteúdo preenchido.";
            conteudo.appendChild(vazio);
        }

        if (status) status.hidden = true;
        abrirPainelCompartilhamento("view");
    } catch (erro) {
        console.error("Erro ao abrir pregação:", erro);
        if (status) {
            status.textContent = erro.message || "Não foi possível abrir a pregação.";
            status.hidden = false;
        }
    }
}


/* -----------------------------------------
   PREPARAR DADOS PARA SALVAMENTO
----------------------------------------- */

function obterDadosFormularioPregacao() {
    const tema = obterTextoCampoPregacao("sharing-sermon-theme");
    
    const temaEncontrado = temasPregacao.find(
        item => item.titulo.toLowerCase() === tema.toLowerCase()
    );

    return {
        title: obterTextoCampoPregacao("sharing-sermon-title"),
        theme_name: tema,
        theme_category: obterTextoCampoPregacao("sharing-sermon-category-input"),
        theme_description:
            temaEncontrado?.descricao || metadadosTemaPregacao.descricao,
        theme_biblical_approach:
            temaEncontrado?.abordagem || metadadosTemaPregacao.abordagem,
        objective: obterTextoCampoPregacao("sharing-sermon-objective"),
        category: obterTextoCampoPregacao("sharing-sermon-category-input"),
        audience: obterTextoCampoPregacao("sharing-sermon-audience"),
        main_passage: obterTextoCampoPregacao("sharing-sermon-main-passage"),
        biblical_references: obterTextoCampoPregacao("sharing-sermon-references"),
        introduction: obterTextoCampoPregacao("sharing-sermon-introduction"),
        main_points: obterTextoCampoPregacao("sharing-sermon-points"),
        applications: obterTextoCampoPregacao("sharing-sermon-applications"),
        conclusion: obterTextoCampoPregacao("sharing-sermon-conclusion"),
        personal_notes: obterTextoCampoPregacao("sharing-sermon-notes"),
        development: obterTextoCampoPregacao("sharing-sermon-development"),
    };
}


/* -----------------------------------------
   SALVAR PREGAÇÃO
----------------------------------------- */

async function salvarPregacao(evento) {
    evento.preventDefault();

    const botao = obterCampoPregacao("sharing-save-sermon");
    const status = obterCampoPregacao("sharing-sermon-form-status");

    const id = obterTextoCampoPregacao("sharing-sermon-id");
    const sermon = obterDadosFormularioPregacao();

    const study_ids = [
        ...new Set(pregaçãoEstudosSelecionados.map(estudo => estudo.id))
    ];

    if (!sermon.title && !sermon.theme_name) {
        status.textContent =
            "Informe pelo menos um título ou tema para identificar a pregação.";

        status.hidden = false;
        return;
    }

    botao.disabled = true;
    status.hidden = true;

    try {
        let resultado;

        if (id) {
            resultado = await requisicao("sermon-update", {
                id,
                sermon,
                study_ids
            });
        } else {
            resultado = await requisicao("sermon-create", {
                sermon,
                study_ids
            });
        }

        if (!resultado?.success) {
            throw new Error(
                resultado?.error || "Não foi possível salvar a pregação."
            );
        }

        pregaçãoEmEdicao = resultado.sermon || null;

        await carregarPregacoes();

        limparFormularioPregacao();

        abrirPainelCompartilhamento("sermons");

    } catch (erro) {
        console.error("Erro ao salvar pregação:", erro);

        status.textContent =
            erro.message || "Não foi possível salvar a pregação.";

        status.hidden = false;

    } finally {
        botao.disabled = false;
    }
}


/* -----------------------------------------
   EXCLUIR PREGAÇÃO
----------------------------------------- */

async function excluirPregacao(id) {
    if (!id) return;

    const confirmar = confirm(
        "Deseja realmente excluir esta pregação? Os estudos originais vinculados a ela serão preservados."
    );

    if (!confirmar) return;

    const status = obterCampoPregacao("sharing-sermons-status");

    try {
        const resultado = await requisicao("sermon-delete", {
            id,
            confirm: true
        });

        if (!resultado?.success) {
            throw new Error(
                resultado?.error || "Não foi possível excluir a pregação."
            );
        }

        await carregarPregacoes();

    } catch (erro) {
        console.error("Erro ao excluir pregação:", erro);

        status.textContent =
            erro.message || "Não foi possível excluir a pregação.";

        status.hidden = false;
    }
}


/* =========================================
   ESTUDOS VINCULADOS À PREGAÇÃO
========================================= */


/* -----------------------------------------
   CARREGAR CADERNOS E ESTUDOS
----------------------------------------- */

async function carregarEstudosDisponiveisPregacao() {
    if (carregandoEstudosPregacao) return;

    carregandoEstudosPregacao = true;

    try {
        const resultadoCadernos = await requisicao("study-list-notebooks");

        if (
            !resultadoCadernos?.success ||
            !Array.isArray(resultadoCadernos.notebooks)
        ) {
            throw new Error("Não foi possível carregar os cadernos.");
        }

        cadernosDisponiveisPregacao = resultadoCadernos.notebooks;

        const resultados = await Promise.all(
            cadernosDisponiveisPregacao.map(async caderno => {
                const resultado = await requisicao(
                    "study-list-notebook-notes",
                    { notebook_id: caderno.id }
                );

                if (!resultado?.success || !Array.isArray(resultado.notes)) {
                    throw new Error(
                        `Não foi possível carregar os estudos de ${caderno.title}.`
                    );
                }

                return {
                    caderno,
                    notes: resultado.notes
                };
            })
        );

        const estudosPorId = new Map();

        resultados.forEach(({ caderno, notes }) => {
            notes.forEach(estudo => {
                if (!estudo?.id) return;

                if (!estudosPorId.has(estudo.id)) {
                    estudosPorId.set(estudo.id, {
                        id: estudo.id,
                        title: estudo.title || "Estudo sem título",
                        study_type: estudo.study_type || "",
                        updated_at: estudo.updated_at || null,
                        notebookTitles: []
                    });
                }

                const item = estudosPorId.get(estudo.id);

                if (!item.notebookTitles.includes(caderno.title)) {
                    item.notebookTitles.push(caderno.title);
                }
            });
        });

        estudosDisponiveisPregacao = [...estudosPorId.values()];

        // Complementa os estudos já vinculados, mesmo se não aparecerem
        // em nenhum caderno no momento da consulta.
        pregaçãoEstudosSelecionados = pregaçãoEstudosSelecionados.map(vinculado => {
            const encontrado = estudosDisponiveisPregacao.find(
                estudo => estudo.id === vinculado.id
            );

            return encontrado
                ? { ...encontrado }
                : vinculado;
        });

        preencherFiltroCadernosPregacao();

    } catch (erro) {
        console.error("Erro ao carregar estudos disponíveis:", erro);
        throw erro;

    } finally {
        carregandoEstudosPregacao = false;
    }
}


/* -----------------------------------------
   FILTRO DE CADERNOS
----------------------------------------- */

function preencherFiltroCadernosPregacao() {
    const select = obterCampoPregacao("sharing-study-notebook-filter");

    if (!select) return;

    select.replaceChildren();

    const todos = document.createElement("option");
    todos.value = "";
    todos.textContent = "Todos os cadernos";

    select.appendChild(todos);

    cadernosDisponiveisPregacao.forEach(caderno => {
        const opcao = document.createElement("option");

        opcao.value = caderno.id;
        opcao.textContent = caderno.title;

        select.appendChild(opcao);
    });
}


/* -----------------------------------------
   ABRIR SELETOR DE ESTUDOS
----------------------------------------- */

async function abrirSeletorEstudosPregacao() {
    const dialog = obterCampoPregacao("sharing-studies-dialog");
    const lista = obterCampoPregacao("sharing-available-studies");

    if (!dialog || !lista) return;

    lista.textContent = "Carregando estudos disponíveis...";

    try {
        await carregarEstudosDisponiveisPregacao();

        renderizarEstudosDisponiveisPregacao();

        if (!dialog.open) dialog.showModal();

    } catch (erro) {
        lista.textContent =
            erro.message || "Não foi possível carregar os estudos.";
    }
}


/* -----------------------------------------
   RENDERIZAR ESTUDOS DISPONÍVEIS
----------------------------------------- */

function renderizarEstudosDisponiveisPregacao() {
    const lista = obterCampoPregacao("sharing-available-studies");

    const pesquisa = obterTextoCampoPregacao("sharing-study-search")
        .toLowerCase();

    const cadernoId = obterTextoCampoPregacao(
        "sharing-study-notebook-filter"
    );

    if (!lista) return;

    lista.replaceChildren();

    const filtrados = estudosDisponiveisPregacao.filter(estudo => {
        const correspondeTitulo = estudo.title
            .toLowerCase()
            .includes(pesquisa);

        const cadernoSelecionado = cadernosDisponiveisPregacao.find(
            caderno => caderno.id === cadernoId
        );

        const correspondeCaderno =
            !cadernoId ||
            estudo.notebookTitles.includes(cadernoSelecionado?.title);

        return correspondeTitulo && correspondeCaderno;
    });

    if (filtrados.length === 0) {
        lista.textContent = "Nenhum estudo encontrado.";
        return;
    }

    filtrados.forEach(estudo => {
        const item = document.createElement("label");
        item.className = "sharing-available-study";

        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.value = estudo.id;

        checkbox.checked = pregaçãoEstudosSelecionados.some(
            vinculado => vinculado.id === estudo.id
        );

        const informacoes = document.createElement("span");

        const titulo = document.createElement("strong");
        titulo.textContent = estudo.title;

        const cadernos = document.createElement("small");
        cadernos.textContent = estudo.notebookTitles.length
            ? estudo.notebookTitles.join(" · ")
            : "Sem caderno associado";

        informacoes.append(titulo, cadernos);
        item.append(checkbox, informacoes);

        lista.appendChild(item);
    });
}


/* -----------------------------------------
   CONFIRMAR SELEÇÃO
----------------------------------------- */

function confirmarEstudosPregacao() {
    const lista = obterCampoPregacao("sharing-available-studies");

    const selecionados = [
        ...lista.querySelectorAll('input[type="checkbox"]:checked')
    ].map(checkbox => checkbox.value);

    pregaçãoEstudosSelecionados = selecionados
        .map(id => estudosDisponiveisPregacao.find(estudo => estudo.id === id))
        .filter(Boolean);

    renderizarEstudosVinculadosPregacao();

    obterCampoPregacao("sharing-studies-dialog")?.close();
}


/* -----------------------------------------
   RENDERIZAR ESTUDOS VINCULADOS
----------------------------------------- */

function renderizarEstudosVinculadosPregacao() {
    const container = obterCampoPregacao("sharing-linked-studies");

    if (!container) return;

    container.replaceChildren();

    if (pregaçãoEstudosSelecionados.length === 0) {
        const mensagem = document.createElement("p");
        mensagem.textContent = "Nenhum estudo vinculado a esta pregação.";
        container.appendChild(mensagem);
        return;
    }

    pregaçãoEstudosSelecionados.forEach(estudo => {
        const item = document.createElement("article");
        item.className = "sharing-linked-study";

        const titulo = document.createElement("strong");
        titulo.textContent = estudo.title;

        const cadernos = document.createElement("small");
        cadernos.textContent = estudo.notebookTitles?.length
            ? estudo.notebookTitles.join(" · ")
            : "Estudo original";

        const abrir = document.createElement("button");
        abrir.type = "button";
        abrir.className = "sharing-secondary-button";
        abrir.textContent = "Abrir estudo original";

        abrir.addEventListener("click", () => {
            navegarPara("estudos");
            abrirEstudo(estudo.id);
        });

        const remover = document.createElement("button");
        remover.type = "button";
        remover.className = "sharing-secondary-button";
        remover.textContent = "Desvincular";

        remover.addEventListener("click", () => {
            pregaçãoEstudosSelecionados =
                pregaçãoEstudosSelecionados.filter(
                    vinculado => vinculado.id !== estudo.id
                );

            renderizarEstudosVinculadosPregacao();
        });

        item.append(titulo, cadernos, abrir, remover);
        container.appendChild(item);
    });
}


/* Configuração dos eventos */

function configurarCompartilhandoPalavra() {
    const secao = document.getElementById("section-compartilhar");

    if (!secao || secao.dataset.configured === "true") return;

    secao.dataset.configured = "true";

    preencherCategoriasPregacao();
    renderizarTemasPregacao();

    secao.querySelectorAll("[data-sharing-tab]").forEach(botao => {
        botao.addEventListener("click", () => {
            abrirPainelCompartilhamento(botao.dataset.sharingTab);
        });
    });

    document.getElementById("sharing-theme-categories")
        ?.addEventListener("click", evento => {
            const botao = evento.target.closest("[data-category]");

            if (!botao) return;

            categoriaTemaSelecionada = botao.dataset.category;

            document.querySelectorAll(".sharing-category-button")
                .forEach(item => {
                    item.classList.toggle("active", item === botao);
                });

            renderizarTemasPregacao();
        });

    document.getElementById("sharing-new-sermon")
        ?.addEventListener("click", () => iniciarPregacaoComTema({
            titulo: "",
            categoria: "",
            passagem: "",
            abordagem: ""
        }));

    document.getElementById("sharing-create-first-sermon")
        ?.addEventListener("click", () => iniciarPregacaoComTema({
            titulo: "",
            categoria: "",
            passagem: "",
            abordagem: ""
        }));

    document.getElementById("sharing-view-back")
        ?.addEventListener("click", () => abrirPainelCompartilhamento("sermons"));

    document.getElementById("sharing-cancel-sermon")
        ?.addEventListener("click", () => {
            abrirPainelCompartilhamento("sermons");
        });

                // Carregar pregações ao acessar a aba.
        secao.querySelector('[data-sharing-tab="sermons"]')
            ?.addEventListener("click", carregarPregacoes);

        // Pesquisa e filtro.
        obterCampoPregacao("sharing-sermon-search")
            ?.addEventListener("input", renderizarPregacoes);

        obterCampoPregacao("sharing-sermon-category")
            ?.addEventListener("change", renderizarPregacoes);

        // Salvar pregação.
        obterCampoPregacao("sharing-sermon-form")
            ?.addEventListener("submit", salvarPregacao);

        // Abrir seletor de estudos.
        obterCampoPregacao("sharing-add-studies")
            ?.addEventListener("click", abrirSeletorEstudosPregacao);

        // Pesquisar estudos.
        obterCampoPregacao("sharing-study-search")
            ?.addEventListener("input", renderizarEstudosDisponiveisPregacao);

        // Filtrar estudos por caderno.
        obterCampoPregacao("sharing-study-notebook-filter")
            ?.addEventListener("change", renderizarEstudosDisponiveisPregacao);

        // Confirmar seleção.
        obterCampoPregacao("sharing-confirm-studies")
            ?.addEventListener("click", confirmarEstudosPregacao);

        // Fechar seletor.
        obterCampoPregacao("sharing-close-studies")
            ?.addEventListener("click", () => {
                obterCampoPregacao("sharing-studies-dialog")?.close();
            });

        obterCampoPregacao("sharing-cancel-study-selection")
            ?.addEventListener("click", () => {
                obterCampoPregacao("sharing-studies-dialog")?.close();
            });

    abrirPainelCompartilhamento("themes");
}


async function carregarVersiculoDoDia() {
    if (versiculoDoDiaCarregando) return;

    const textoElemento = document.getElementById("daily-verse-text");
    const referenciaElemento = document.getElementById("daily-verse-reference");
    const statusElemento = document.getElementById("daily-verse-status");

    if (!textoElemento || !referenciaElemento || !statusElemento) return;

    versiculoDoDiaCarregando = true;

    try {
        statusElemento.textContent = "Preparando a palavra de hoje...";

        // Data atual no horário de Brasília.
        const dataHoje = new Intl.DateTimeFormat("en-CA", {
            timeZone: "America/Sao_Paulo",
            year: "numeric",
            month: "2-digit",
            day: "2-digit"
        }).format(new Date());

        // Gera um número determinístico para cada dia.
        function gerarSemente(data) {
            let semente = 0;

            for (let i = 0; i < data.length; i++) {
                semente = (semente * 31 + data.charCodeAt(i)) >>> 0;
            }

            return semente;
        }

        const semente = gerarSemente(dataHoje);

        // Obtém o índice bíblico sem interferir nos controles da seção Bíblia.
const resultadoIndice = await obterIndiceBiblia();
        if (
            !resultadoIndice?.success ||
            !Array.isArray(resultadoIndice.index?.books)
        ) {
            throw new Error("Não foi possível consultar o índice bíblico.");
        }

        const capitulosDisponiveis = [];

        resultadoIndice.index.books.forEach(livro => {
            (livro.chapters || []).forEach(capitulo => {
                if (capitulo.passage_id) {
                    capitulosDisponiveis.push({
                        livro: livro.title,
                        livroId: livro.id,
                        capitulo: capitulo.title,
                        passageId: capitulo.passage_id
                    });
                }
            });
        });

        if (!capitulosDisponiveis.length) {
            throw new Error("Nenhum capítulo bíblico foi encontrado.");
        }

        // Escolhe sempre o mesmo capítulo para a mesma data.
        const indiceCapitulo = semente % capitulosDisponiveis.length;
        const capituloEscolhido = capitulosDisponiveis[indiceCapitulo];

        const resultadoPassagem = await requisicao("get-bible-passage", {
            passageId: capituloEscolhido.passageId
        });

        if (
            !resultadoPassagem?.success ||
            !resultadoPassagem.passage?.content
        ) {
            console.error(
                "Resposta da consulta do versículo diário:",
                resultadoPassagem
            );

            throw new Error(
                resultadoPassagem?.error ||
                "A YouVersion não retornou o conteúdo da passagem."
            );
        }


const documento = document.createElement("div");
documento.innerHTML = resultadoPassagem.passage.content;

const versiculos = [];
let versiculoAtual = null;

const walker = document.createTreeWalker(
    documento,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    {
        acceptNode(node) {
            if (node.nodeType === Node.ELEMENT_NODE) {
                if (node.matches(".yv-vlbl, .yv-n")) {
                    return NodeFilter.FILTER_REJECT;
                }
            }

            return NodeFilter.FILTER_ACCEPT;
        }
    }
);

let node;

while ((node = walker.nextNode())) {
    if (
        node.nodeType === Node.ELEMENT_NODE &&
        node.matches(".yv-v[v]")
    ) {
        versiculoAtual = {
            numero: node.getAttribute("v"),
            texto: ""
        };

        versiculos.push(versiculoAtual);
        continue;
    }

    if (
        node.nodeType === Node.TEXT_NODE &&
        versiculoAtual
    ) {
        versiculoAtual.texto += " " + node.textContent;
    }
}

versiculos.forEach(versiculo => {
    versiculo.texto = versiculo.texto
        .replace(/\s+/g, " ")
        .trim();
});

const versiculosValidos = versiculos.filter(
    versiculo => versiculo.numero && versiculo.texto
);

if (!versiculosValidos.length) {
    throw new Error("Não foi possível identificar os versículos.");
}


        // Escolhe um versículo de forma determinística.
        const sementeVersiculo =
            (semente * 2654435761) >>> 0;

const indiceVersiculo =
    sementeVersiculo % versiculosValidos.length;

const versiculoEscolhido = versiculosValidos[indiceVersiculo];

const numeroVersiculo = versiculoEscolhido.numero;
const textoVersiculo = versiculoEscolhido.texto;

        if (!numeroVersiculo || !textoVersiculo) {
            throw new Error("O texto do versículo não está disponível.");
        }

        textoElemento.textContent = `“${textoVersiculo}”`;

        referenciaElemento.textContent =
            `${capituloEscolhido.livro} ${capituloEscolhido.capitulo}:${numeroVersiculo}`;

        statusElemento.textContent = "Uma passagem para acompanhar nossa caminhada hoje.";

    } catch (error) {
        console.error("Erro ao carregar versículo diário:", error);

        textoElemento.textContent =
            "Não foi possível carregar a passagem de hoje.";

        referenciaElemento.textContent = "";

    statusElemento.textContent =
statusElemento.textContent =
    error.message || "Tente novamente mais tarde ou explore a Bíblia.";    } finally {
        versiculoDoDiaCarregando = false;
    }
}


async function inicializarAplicacaoAutenticada() {
    if (aplicacaoConfigurada) return true;
    if (aplicacaoInicializando) return aplicacaoInicializando;

    aplicacaoInicializando = (async () => {
        try {
            if (window.UserPreferences) {
                try {
                    await window.UserPreferences.load();
                } catch (error) {
                    // Preferências são complementares; uma falha não deve bloquear o aplicativo.
                    console.warn("Não foi possível carregar as preferências do usuário:", error);
                }
            }

            configurarNavegacao();
            configurarCompartilhandoPalavra();
            carregarVersiculoDoDia();
            aplicacaoConfigurada = true;
            console.log("Nosso Viver em Deus iniciado com sucesso.");
            return true;
        } catch (error) {
            aplicacaoConfigurada = false;
            console.error("Falha ao inicializar o Nosso Viver em Deus:", error);
            return false;
        } finally {
            aplicacaoInicializando = null;
        }
    })();

    return aplicacaoInicializando;
}

async function iniciarPagina() {
    // Reutiliza a autenticação centralizada em Global.js.
    const entrou = await iniciarAutenticacao();
    if (!entrou) return;
    await inicializarAplicacaoAutenticada();
}

// O login/cadastro ocorre depois que a página já foi carregada.
// Este listener inicializa a aplicação sem exigir um reload manual.
window.addEventListener("nosso-viver:authenticated", () => {
    inicializarAplicacaoAutenticada();
});

async function carregarEpisodioMaisRecente() {
    if (podcastCarregado || podcastCarregando) return;

    podcastCarregando = true;

    const titulo = document.getElementById("podcast-episode-title");
    const descricao = document.getElementById("podcast-episode-description");
    const data = document.getElementById("podcast-episode-date");
    const capa = document.getElementById("podcast-episode-cover");
    const link = document.getElementById("podcast-episode-link");
    const status = document.getElementById("podcast-status");

    try {
        if (status) status.textContent = "Carregando episódio mais recente...";

        const resultado = await requisicao("get-latest-podcast-episode");

        if (!resultado?.success || !resultado.episode) {
            throw new Error(resultado?.error || "Não foi possível carregar o episódio.");
        }

        const episodio = resultado.episode;

        episodiosPodcast = Array.isArray(resultado.episodes)
        ? resultado.episodes
        : [episodio];

        configurarRoletaPodcast();

        const botaoRoleta = document.getElementById("podcast-roulette-button");

        if (botaoRoleta) {
            botaoRoleta.disabled = episodiosPodcast.length === 0;
        }

        if (titulo) titulo.textContent = episodio.title || "Episódio mais recente";

        if (descricao) {
            descricao.textContent = episodio.description || "Confira o episódio mais recente do Teologia da Reforma.";
        }

        if (data) {
            data.textContent = episodio.pub_date
                ? new Date(episodio.pub_date).toLocaleDateString("pt-BR")
                : "";
        }

        if (capa) {
            if (episodio.image_url) {
                capa.src = episodio.image_url;
                capa.hidden = false;
            } else {
                capa.removeAttribute("src");
                capa.hidden = true;
            }
        }

        const playerConfigurado = atualizarPlayerSpotify(episodio);

        if (link) {
            link.href = obterUrlSpotify(episodio);
            link.hidden = false;
            link.textContent = episodio.spotify_episode_id
                ? "Abrir episódio no Spotify"
                : "Abrir podcast no Spotify";
        }

        if (status && playerConfigurado) status.textContent = "";

        podcastCarregado = true;

    } catch (erro) {
        console.error("Erro ao carregar podcast:", erro);

        if (status) {
            status.textContent = "Não foi possível carregar o episódio. Tente novamente.";
        }

    } finally {
        podcastCarregando = false;
    }
}


function configurarRoletaPodcast() {
    if (roletaConfigurada) return;

    const botao = document.getElementById("podcast-roulette-button");

    if (!botao) return;

    botao.addEventListener("click", sortearEpisodioPodcast);

    roletaConfigurada = true;
}


let roletaEmAndamento = false;

function sortearEpisodioPodcast() {
    if (episodiosPodcast.length === 0 || roletaEmAndamento) return;

    const botao = document.getElementById("podcast-roulette-button");
    const resultado = document.getElementById("podcast-roulette-result");
    const placeholder = document.getElementById("podcast-roulette-placeholder");
    if (!resultado || !botao) return;

    roletaEmAndamento = true;
    botao.disabled = true;
    botao.textContent = "Sorteando...";

    if (placeholder) {
        placeholder.hidden = true;
    }

    const titulo = document.createElement("h3");
    titulo.textContent = "Preparando o sorteio...";

    resultado.replaceChildren(titulo);

    const indiceSorteado = Math.floor(Math.random() * episodiosPodcast.length);
    const episodioEscolhido = episodiosPodcast[indiceSorteado];

    let contador = 0;
    const duracao = 2400;
    const intervalo = 100;

    const animacao = setInterval(() => {
        const episodioAleatorio =
            episodiosPodcast[Math.floor(Math.random() * episodiosPodcast.length)];

        titulo.textContent = episodioAleatorio.title;
        contador += intervalo;

        if (contador >= duracao) {
            clearInterval(animacao);



        const capa = document.createElement("img");
        capa.className = "podcast-roulette-cover";
        capa.alt = "Capa do episódio sorteado";

        if (episodioEscolhido.image_url) {
            capa.src = episodioEscolhido.image_url;
        } else {
            capa.hidden = true;
        }

        const data = document.createElement("p");
        data.textContent = episodioEscolhido.pub_date
            ? new Date(episodioEscolhido.pub_date).toLocaleDateString("pt-BR")
            : "";

        const descricao = document.createElement("p");
        descricao.textContent =
            episodioEscolhido.description || "Sem descrição disponível.";

        resultado.append(capa, data, descricao);

        const link = document.createElement("a");
        link.href = obterUrlSpotify(episodioEscolhido);
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.className = "podcast-roulette-link";
        link.textContent = episodioEscolhido.spotify_episode_id
            ? "Abrir episódio no Spotify"
            : "Abrir podcast no Spotify";
        resultado.append(link);

        atualizarPlayerSpotify(episodioEscolhido);

            botao.disabled = false;
            botao.textContent = "Sortear novamente";
            roletaEmAndamento = false;
        }
    }, intervalo);
}



/* =========================================================
   SALVAMENTO DO ESTUDO — EVENTOS DELEGADOS
   Registrados fora da inicialização autenticada para evitar
   dependência da ordem de abertura do modal.
========================================================= */
(function configurarEventosSalvamentoEstudo() {
    if (document.documentElement.dataset.studySaveEventsConfigured === "true") {
        return;
    }

    document.addEventListener("click", evento => {
        const origem = evento.target;
        const botao = origem instanceof Element
            ? origem.closest("#study-note-submit")
            : null;

        if (!botao) return;

        evento.preventDefault();
        evento.stopPropagation();
        void salvarEstudo(evento);
    }, true);

    document.addEventListener("submit", evento => {
        const formulario = evento.target;
        if (!(formulario instanceof HTMLFormElement) || formulario.id !== "study-note-form") {
            return;
        }

        evento.preventDefault();
        evento.stopPropagation();
        void salvarEstudo(evento);
    }, true);

    document.documentElement.dataset.studySaveEventsConfigured = "true";
})();

iniciarPagina();
