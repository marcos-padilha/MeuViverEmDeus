/*
 * Preferências individuais do usuário.
 * Persistência exclusivamente pela Edge Function autenticada; nenhum dado sensível
 * é armazenado em localStorage.
 */
(() => {
    let preferences = {};
    let ownerId = null;
    let loaded = false;
    let loadPromise = null;
    let saveQueue = Promise.resolve();
    let stateVersion = 0;

    function clone(value) {
        return JSON.parse(JSON.stringify(value ?? {}));
    }

    function emit(name, detail = {}) {
        window.dispatchEvent(new CustomEvent(name, { detail }));
    }

    async function currentUserId() {
        const { data, error } = await supabaseClient.auth.getUser();
        if (error) throw error;
        if (!data?.user?.id) throw new Error("É necessário entrar para carregar suas preferências.");
        return data.user.id;
    }

    async function load(force = false) {
        const userId = await currentUserId();
        if (!force && loaded && ownerId === userId) return clone(preferences);
        if (loadPromise && ownerId === userId) return loadPromise;

        ownerId = userId;
        const requestVersion = stateVersion;
        const pendingLoad = (async () => {
            const result = await requisicao("preferences-get");
            if (ownerId !== userId || stateVersion !== requestVersion) {
                throw new Error("A conta mudou durante o carregamento das preferências.");
            }
            preferences = result?.preferences && typeof result.preferences === "object" && !Array.isArray(result.preferences)
                ? clone(result.preferences)
                : {};
            loaded = true;
            emit("user-preferences:loaded", { preferences: clone(preferences) });
            return clone(preferences);
        })();
        loadPromise = pendingLoad;

        try {
            return await pendingLoad;
        } finally {
            if (loadPromise === pendingLoad) loadPromise = null;
        }
    }

    async function update(partial) {
        if (!partial || typeof partial !== "object" || Array.isArray(partial)) {
            throw new TypeError("As preferências devem ser enviadas como um objeto.");
        }
        await load();
        const expectedOwner = ownerId;
        const expectedVersion = stateVersion;

        const operation = saveQueue.then(async () => {
            const actualOwner = await currentUserId();
            if (actualOwner !== expectedOwner || stateVersion !== expectedVersion) {
                throw new Error("A conta mudou. As preferências não foram salvas.");
            }
            const next = { ...preferences, ...clone(partial) };
            const result = await requisicao("preferences-update", { preferences: next });
            if (ownerId !== expectedOwner || stateVersion !== expectedVersion) {
                throw new Error("A conta mudou durante o salvamento das preferências.");
            }
            preferences = result?.preferences && typeof result.preferences === "object"
                ? clone(result.preferences)
                : next;
            loaded = true;
            emit("user-preferences:changed", { preferences: clone(preferences) });
            return clone(preferences);
        });
        saveQueue = operation.catch(() => {});
        return operation;
    }

    function get(key, fallback = undefined) {
        if (key == null) return clone(preferences);
        return Object.prototype.hasOwnProperty.call(preferences, key)
            ? clone(preferences[key])
            : fallback;
    }

    function clear() {
        stateVersion += 1;
        preferences = {};
        ownerId = null;
        loaded = false;
        loadPromise = null;
        emit("user-preferences:cleared");
    }

    window.UserPreferences = Object.freeze({ load, update, get, clear });

    window.addEventListener("nosso-viver:authenticated", () => {
        load(true).catch(error => console.warn("Não foi possível carregar as preferências:", error));
    });
    window.addEventListener("nosso-viver:unauthenticated", clear);
})();
