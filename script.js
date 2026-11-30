
"use strict";

/* =========================================================
   XSPORTS - CONFIGURACIÓN
========================================================= */

const USERS_URL = "https://raw.githubusercontent.com/etcsysconfignetwork-devops/secdev-projects/main/users.json";
const EVENTS_URL = "https://raw.githubusercontent.com/etcsysconfignetwork-devops/secdev-projects/main/events.json";

const SESSION_KEY = "xsports_session";

let users = [];
let events = [];

let usersLoaded = false;
let eventsLoaded = false;

let hlsPlayer = null;
let shakaPlayer = null;

let deferredInstallPrompt = null;

let playbackRequest = 0;


/* =========================================================
   ELEMENTOS DEL DOM
========================================================= */

const loginScreen = document.getElementById("loginScreen");
const eventsScreen = document.getElementById("eventsScreen");
const playerScreen = document.getElementById("playerScreen");

const usernameInput = document.getElementById("username");
const passwordInput = document.getElementById("password");

const loginButton = document.getElementById("loginButton");
const loginError = document.getElementById("loginError");

const logoutButton = document.getElementById("logoutButton");
const installButton = document.getElementById("installButton");

const eventsGrid = document.getElementById("eventsGrid");
const eventCounter = document.getElementById("eventCounter");

const backButton = document.getElementById("backButton");

const video = document.getElementById("videoPlayer");
const playerTitle = document.getElementById("playerTitle");

const playerLoading = document.getElementById("playerLoading");
const playerError = document.getElementById("playerError");


/* =========================================================
   INICIALIZACIÓN
========================================================= */

document.addEventListener("DOMContentLoaded", init);

async function init() {
    setupControls();
    setupInstallPrompt();
    registerServiceWorker();

    loginButton.disabled = true;

    await Promise.all([
        loadUsers(),
        loadEvents()
    ]);

    loginButton.disabled = false;

    checkExistingSession();
}


/* =========================================================
   SERVICE WORKER
========================================================= */

function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) {
        return;
    }

    window.addEventListener("load", async () => {
        try {
            await navigator.serviceWorker.register(
                "./service-worker.js"
            );
        } catch (error) {
            console.error("Error registrando Service Worker:", error);
        }
    });
}


/* =========================================================
   CARGAR USUARIOS
========================================================= */

async function loadUsers() {
    try {
        const response = await fetch(USERS_URL, {
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error(
                `Error HTTP ${response.status} al cargar users.json`
            );
        }

        const data = await response.json();

        if (!Array.isArray(data)) {
            throw new Error(
                "users.json debe contener una lista de usuarios."
            );
        }

        users = data.filter(user => {
            return (
                user &&
                typeof user === "object" &&
                user.username !== undefined &&
                user.password !== undefined
            );
        });

        usersLoaded = true;

        loginError.textContent = "";

    } catch (error) {
        users = [];
        usersLoaded = false;

        console.error("Error cargando usuarios:", error);

        loginError.textContent =
            "No se pudo cargar la información de usuarios. Intenta recargar la aplicación.";
    }
}


/* =========================================================
   CARGAR EVENTOS
========================================================= */

async function loadEvents() {
    try {
        const response = await fetch(EVENTS_URL, {
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error(
                `Error HTTP ${response.status} al cargar events.json`
            );
        }

        const data = await response.json();

        if (!Array.isArray(data)) {
            throw new Error(
                "events.json debe contener una lista de eventos."
            );
        }

        events = data.filter(event => {
            return event && typeof event === "object";
        });

        eventsLoaded = true;

        renderEvents();

    } catch (error) {
        events = [];
        eventsLoaded = false;

        console.error("Error cargando eventos:", error);

        eventsGrid.replaceChildren();

        const message = document.createElement("p");

        message.className = "events-empty";
        message.textContent =
            "No se pudieron cargar los eventos. Verifica events.json e intenta nuevamente.";

        eventsGrid.appendChild(message);

        eventCounter.textContent = "Error al cargar";
    }
}


/* =========================================================
   LOGIN
========================================================= */

loginButton.addEventListener("click", login);

passwordInput.addEventListener("keydown", event => {
    if (event.key === "Enter") {
        login();
    }
});

usernameInput.addEventListener("keydown", event => {
    if (event.key === "Enter") {
        passwordInput.focus();
    }
});

function login() {
    const username = usernameInput.value.trim();
    const password = passwordInput.value;

    loginError.textContent = "";

    if (!username || !password) {
        loginError.textContent =
            "Ingrese usuario y contraseña.";
        return;
    }

    if (!usersLoaded) {
        loginError.textContent =
            "No se pudieron cargar los usuarios. Recarga la aplicación.";
        return;
    }

    const user = users.find(item => {
        return (
            String(item.username) === username &&
            String(item.password) === password
        );
    });

    if (!user) {
        loginError.textContent =
            "Usuario o contraseña incorrectos.";
        return;
    }

    if (isExpired(user.expire)) {
        loginError.textContent =
            "La cuenta se encuentra vencida.";
        return;
    }

    const session = {
        username: user.username,
        expire: user.expire || null,
        loginTime: Date.now()
    };

    try {
        localStorage.setItem(
            SESSION_KEY,
            JSON.stringify(session)
        );
    } catch (error) {
        console.error("Error guardando sesión:", error);

        loginError.textContent =
            "No se pudo guardar la sesión en este dispositivo.";

        return;
    }

    passwordInput.value = "";

    showEvents();
}


/* =========================================================
   VALIDAR VENCIMIENTO
========================================================= */

function isExpired(expireDate) {
    // Una fecha vacía significa que no hay vencimiento.
    if (
        expireDate === undefined ||
        expireDate === null ||
        expireDate === ""
    ) {
        return false;
    }

    const dateString = String(expireDate).trim();

    // Se espera el formato YYYY-MM-DD.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
        console.error(
            "Fecha de vencimiento inválida:",
            expireDate
        );

        // Una fecha mal configurada no debe dar acceso.
        return true;
    }

    const expiration = new Date(
        `${dateString}T23:59:59`
    );

    if (Number.isNaN(expiration.getTime())) {
        return true;
    }

    return Date.now() > expiration.getTime();
}


/* =========================================================
   COMPROBAR SESIÓN EXISTENTE
========================================================= */

function checkExistingSession() {
    let session;

    try {
        const sessionData = localStorage.getItem(SESSION_KEY);

        if (!sessionData) {
            showLogin();
            return;
        }

        session = JSON.parse(sessionData);

    } catch (error) {
        console.error("Sesión inválida:", error);

        forceLogout();
        return;
    }

    if (!usersLoaded) {
        showLogin();

        loginError.textContent =
            "No se pudieron verificar los usuarios. Recarga la aplicación.";

        return;
    }

    if (!session.username) {
        forceLogout();
        return;
    }

    const currentUser = users.find(item => {
        return (
            String(item.username) ===
            String(session.username)
        );
    });

    if (!currentUser || isExpired(currentUser.expire)) {
        forceLogout();
        return;
    }

    // Se utiliza la fecha actual del JSON, no una fecha
    // antigua guardada en el almacenamiento local.
    showEvents();
}


/* =========================================================
   COMPROBAR EXPIRACIÓN DE SESIÓN
========================================================= */

function checkSessionExpiration() {
    const sessionData = localStorage.getItem(SESSION_KEY);

    if (!sessionData) {
        return;
    }

    try {
        const session = JSON.parse(sessionData);

        const currentUser = users.find(item => {
            return (
                String(item.username) ===
                String(session.username)
            );
        });

        if (!currentUser || isExpired(currentUser.expire)) {
            forceLogout();
        }

    } catch (error) {
        console.error("Error comprobando sesión:", error);
        forceLogout();
    }
}


// Comprobar periódicamente si la cuenta venció.
setInterval(checkSessionExpiration, 30000);


// Comprobar también cuando el usuario vuelve a la aplicación.
document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
        checkSessionExpiration();
    }
});


/* =========================================================
   MOSTRAR LOGIN
========================================================= */

function showLogin() {
    loginScreen.classList.remove("hidden");
    eventsScreen.classList.add("hidden");
    playerScreen.classList.add("hidden");

    loginError.textContent = "";

    setTimeout(() => {
        usernameInput.focus();
    }, 100);
}


/* =========================================================
   MOSTRAR EVENTOS
========================================================= */

function showEvents() {
    loginScreen.classList.add("hidden");
    eventsScreen.classList.remove("hidden");
    playerScreen.classList.add("hidden");

    renderEvents();
}


/* =========================================================
   CERRAR SESIÓN
========================================================= */

logoutButton.addEventListener("click", forceLogout);

async function forceLogout() {
    localStorage.removeItem(SESSION_KEY);

    await stopPlayer();

    usernameInput.value = "";
    passwordInput.value = "";

    playerError.textContent = "";
    loginError.textContent = "";

    showLogin();
}


/* =========================================================
   VALIDAR URL
========================================================= */

function getSafeURL(value) {
    if (typeof value !== "string" || !value.trim()) {
        return null;
    }

    try {
        const url = new URL(value.trim(), window.location.href);

        if (
            url.protocol !== "https:" &&
            url.protocol !== "http:"
        ) {
            return null;
        }

        return url.href;

    } catch {
        return null;
    }
}


/* =========================================================
   CREAR TARJETAS DE EVENTOS
========================================================= */

function renderEvents() {
    eventsGrid.replaceChildren();

    eventCounter.textContent =
        `${events.length} eventos`;

    if (!events.length) {
        const message = document.createElement("p");

        message.className = "events-empty";
        message.textContent =
            eventsLoaded
                ? "No hay eventos disponibles."
                : "No se pudieron cargar los eventos.";

        eventsGrid.appendChild(message);
        return;
    }

    events.forEach((event, index) => {
        const card = document.createElement("button");

        card.type = "button";
        card.className = "event-card";
        card.dataset.index = String(index);

        const iconContainer = document.createElement("div");
        iconContainer.className = "event-icon";

        const safeIcon = getSafeURL(event.icon);

        if (safeIcon) {
            const image = document.createElement("img");

            image.src = safeIcon;
            image.alt = "";
            image.loading = "lazy";
            image.decoding = "async";

            image.addEventListener("error", () => {
                image.remove();
                createIconPlaceholder(iconContainer);
            }, { once: true });

            iconContainer.appendChild(image);

        } else {
            createIconPlaceholder(iconContainer);
        }

        const name = document.createElement("div");

        name.className = "event-name";
        name.textContent =
            event.name || `Evento ${index + 1}`;

        const type = document.createElement("div");

        type.className = "event-type";
        type.textContent =
            event.type || "M3U8";

        card.append(
            iconContainer,
            name,
            type
        );

        card.addEventListener("click", () => {
            openEvent(event);
        });

        eventsGrid.appendChild(card);
    });

    focusFirstEvent();
}


function createIconPlaceholder(container) {
    const placeholder = document.createElement("div");

    placeholder.className = "event-icon-placeholder";
    placeholder.textContent = "X";

    container.appendChild(placeholder);
}


/* =========================================================
   ABRIR EVENTO
========================================================= */

async function openEvent(event) {
    const safeURL = getSafeURL(event.url);

    if (!safeURL) {
        alert(
            "Este evento no tiene una URL de transmisión válida."
        );
        return;
    }

    const currentRequest = ++playbackRequest;

    eventsScreen.classList.add("hidden");
    playerScreen.classList.remove("hidden");

    playerTitle.textContent =
        event.name || "Xsports";

    playerError.textContent = "";
    playerError.classList.add("hidden");

    playerLoading.classList.remove("hidden");

    await stopPlayer();

    // Evita que una petición anterior siga mostrando errores
    // después de que el usuario haya elegido otro evento.
    if (currentRequest !== playbackRequest) {
        return;
    }

    try {
        const type = String(event.type || "m3u8").toLowerCase();

        if (type === "mpd" || type === "dash") {
            await playMPD({
                ...event,
                url: safeURL
            });
        } else {
            await playM3U8({
                ...event,
                url: safeURL
            });
        }

    } catch (error) {
        console.error("Error iniciando evento:", error);

        if (currentRequest === playbackRequest) {
            showPlayerError(
                "No se pudo iniciar la transmisión. Intenta nuevamente."
            );
        }
    }
}


/* =========================================================
   REPRODUCTOR HLS / M3U8
========================================================= */

async function playM3U8(event) {
    const url = event.url;

    // HLS nativo: Safari y dispositivos compatibles.
    if (
        video.canPlayType(
            "application/vnd.apple.mpegurl"
        )
    ) {
        video.src = url;
        video.load();

        await waitForVideoReady();

        try {
            await video.play();
        } catch (error) {
            // Algunos dispositivos requieren que el usuario
            // pulse el botón de reproducción.
            console.warn("Reproducción automática bloqueada:", error);
        }

        return;
    }

    // HLS.js: Chrome, Android y navegadores compatibles.
    if (
        typeof Hls !== "undefined" &&
        Hls.isSupported()
    ) {
        hlsPlayer = new Hls({
            enableWorker: true,
            lowLatencyMode: true,
            backBufferLength: 30,
            maxBufferLength: 30
        });

        hlsPlayer.on(Hls.Events.MANIFEST_PARSED, async () => {
            hidePlayerLoading();

            try {
                await video.play();
            } catch (error) {
                console.warn("Reproducción automática bloqueada:", error);
            }
        });

        hlsPlayer.on(Hls.Events.ERROR, (eventName, data) => {
            console.error("Error HLS:", data);

            if (data.fatal) {
                showPlayerError(
                    "Error en la transmisión HLS."
                );

                hlsPlayer?.destroy();
                hlsPlayer = null;
            }
        });

        hlsPlayer.loadSource(url);
        hlsPlayer.attachMedia(video);

        return;
    }

    throw new Error(
        "Este navegador no soporta reproducción HLS."
    );
}


/* =========================================================
   ESPERAR METADATOS DEL VIDEO
========================================================= */

function waitForVideoReady() {
    return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
            cleanup();

            reject(
                new Error("Tiempo de espera agotado al cargar el video.")
            );
        }, 20000);

        function cleanup() {
            clearTimeout(timeout);

            video.removeEventListener(
                "loadedmetadata",
                onLoaded
            );

            video.removeEventListener(
                "error",
                onError
            );
        }

        function onLoaded() {
            cleanup();
            hidePlayerLoading();
            resolve();
        }

        function onError() {
            cleanup();

            reject(
                new Error("No se pudo cargar el video.")
            );
        }

        video.addEventListener(
            "loadedmetadata",
            onLoaded,
            { once: true }
        );

        video.addEventListener(
            "error",
            onError,
            { once: true }
        );
    });
}


/* =========================================================
   REPRODUCTOR DASH / MPD + DRM
========================================================= */

async function playMPD(event) {
    if (typeof shaka === "undefined") {
        throw new Error(
            "Shaka Player no está disponible."
        );
    }

    shaka.polyfill.installAll();

    if (!shaka.Player.isBrowserSupported()) {
        throw new Error(
            "Este navegador no soporta DASH."
        );
    }

    shakaPlayer = new shaka.Player(video);

    shakaPlayer.addEventListener("error", eventError => {
        console.error(
            "Error Shaka:",
            eventError.detail
        );

        showPlayerError(
            "Error en el reproductor MPD/DRM."
        );
    });

    // Configuración DRM opcional.
    if (
        event.drm &&
        event.drm.licenseUrl
    ) {
        const licenseURL = getSafeURL(
            event.drm.licenseUrl
        );

        const drmType = String(
            event.drm.type || ""
        ).toLowerCase();

        if (!licenseURL) {
            throw new Error(
                "La URL del servidor DRM no es válida."
            );
        }

        if (drmType === "widevine") {
            shakaPlayer.configure({
                drm: {
                    servers: {
                        "com.widevine.alpha": licenseURL
                    }
                }
            });

        } else if (drmType === "clearkey") {
            shakaPlayer.configure({
                drm: {
                    servers: {
                        "org.w3.clearkey": licenseURL
                    }
                }
            });

        } else if (drmType === "fairplay") {
            console.warn(
                "FairPlay necesita configuración específica para Safari."
            );
        }
    }

    await shakaPlayer.load(event.url);

    hidePlayerLoading();

    try {
        await video.play();
    } catch (error) {
        console.warn("Reproducción automática bloqueada:", error);
    }
}


/* =========================================================
   EVENTOS DEL VIDEO
========================================================= */

video.addEventListener("waiting", () => {
    if (playerScreen.classList.contains("hidden")) {
        return;
    }

    playerLoading.classList.remove("hidden");
});

video.addEventListener("playing", () => {
    hidePlayerLoading();

    playerError.classList.add("hidden");
});

video.addEventListener("canplay", () => {
    hidePlayerLoading();
});


/* =========================================================
   ESTADOS DEL REPRODUCTOR
========================================================= */

function hidePlayerLoading() {
    playerLoading.classList.add("hidden");
}

function showPlayerError(message) {
    hidePlayerLoading();

    playerError.textContent = message;
    playerError.classList.remove("hidden");
}


/* =========================================================
   DETENER REPRODUCTOR
========================================================= */

async function stopPlayer() {
    playbackRequest++;

    if (hlsPlayer) {
        try {
            hlsPlayer.destroy();
        } catch (error) {
            console.warn("Error cerrando HLS:", error);
        }

        hlsPlayer = null;
    }

    if (shakaPlayer) {
        try {
            await shakaPlayer.destroy();
        } catch (error) {
            console.warn("Error cerrando Shaka:", error);
        }

        shakaPlayer = null;
    }

    video.pause();

    video.removeAttribute("src");

    video.load();

    hidePlayerLoading();
}


/* =========================================================
   VOLVER A EVENTOS
========================================================= */

backButton.addEventListener("click", async () => {
    await stopPlayer();

    playerScreen.classList.add("hidden");
    playerError.classList.add("hidden");

    eventsScreen.classList.remove("hidden");

    focusFirstEvent();
});


/* =========================================================
   CONTROLES ANDROID TV
========================================================= */

function setupControls() {
    document.addEventListener(
        "keydown",
        handleTVNavigation
    );
}


function handleTVNavigation(event) {
    if (
        eventsScreen.classList.contains("hidden") ||
        playerScreen.classList.contains("hidden") ||
        document.activeElement === usernameInput ||
        document.activeElement === passwordInput
    ) {
        return;
    }

    const cards = [
        ...eventsGrid.querySelectorAll(".event-card")
    ];

    if (!cards.length) {
        return;
    }

    const current = document.activeElement;

    if (!current.classList.contains("event-card")) {
        if (
            [
                "ArrowUp",
                "ArrowDown",
                "ArrowLeft",
                "ArrowRight"
            ].includes(event.key)
        ) {
            cards[0].focus();
            event.preventDefault();
        }

        return;
    }

    const currentIndex = cards.indexOf(current);

    const columns = getGridColumns();

    let nextIndex = currentIndex;

    switch (event.key) {
        case "ArrowRight":
            nextIndex = currentIndex + 1;
            break;

        case "ArrowLeft":
            nextIndex = currentIndex - 1;
            break;

        case "ArrowDown":
            nextIndex = currentIndex + columns;
            break;

        case "ArrowUp":
            nextIndex = currentIndex - columns;
            break;

        default:
            return;
    }

    event.preventDefault();

    if (
        nextIndex >= 0 &&
        nextIndex < cards.length
    ) {
        cards[nextIndex].focus();
    }
}


function getGridColumns() {
    const gridStyle = getComputedStyle(eventsGrid);

    const columns = gridStyle.gridTemplateColumns
        .split(" ")
        .filter(Boolean)
        .length;

    return Math.max(1, columns);
}


function focusFirstEvent() {
    const first = eventsGrid.querySelector(".event-card");

    if (first) {
        setTimeout(() => {
            first.focus();
        }, 100);
    }
}


/* =========================================================
   INSTALACIÓN PWA
========================================================= */

function setupInstallPrompt() {
    window.addEventListener(
        "beforeinstallprompt",
        event => {
            event.preventDefault();

            deferredInstallPrompt = event;

            installButton.classList.remove("hidden");
        }
    );

    installButton.addEventListener(
        "click",
        async () => {
            if (!deferredInstallPrompt) {
                return;
            }

            deferredInstallPrompt.prompt();

            try {
                await deferredInstallPrompt.userChoice;
            } catch (error) {
                console.warn(
                    "No se pudo completar la instalación:",
                    error
                );
            }

            deferredInstallPrompt = null;

            installButton.classList.add("hidden");
        }
    );

    window.addEventListener("appinstalled", () => {
        deferredInstallPrompt = null;

        installButton.classList.add("hidden");
    });
}
