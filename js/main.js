/*
 * main.js — Comportamiento de www.ferol.dev
 *
 * Sitio estático de una sola página montado sobre fragmentos HTML. Depende de
 * i18n.js (window.i18n), que debe cargarse antes.
 *
 * Responsabilidades:
 *   - Construir el menú lateral a partir de menu.json.
 *   - Cargar fragmentos de content/*.html en el lienzo (#lienzo).
 *   - Panel lateral: integrado en escritorio, overlay en pantallas compactas,
 *     con gestos táctiles y control por teclado (Esc, foco, inert).
 *   - Selector de idioma y re-aplicación de textos e imágenes i18n.
 *   - Imagen de título de la barra superior según la página de contenido: la
 *     clave la declara la página con data-i18n-img-titulo (su i18n guarda la URL).
 *   - Formulario de login de demostración (content/user-login.html).
 *
 * Contratos de los archivos externos:
 *   - menu.json: { "menu": [ { tipo, texto, destino?, icono?, hijos? } ] }
 *       · tipo ∈ { grupo, subnivel, opcion } (coincide con clases CSS y recursos)
 *       · texto = CLAVE i18n, no el texto visible
 *       · destino = ruta del fragmento (ej. "content/inicio.html")
 *       · icono = CLAVE i18n de "menu" que resuelve a la URL del SVG
 *         (ej. "acerca-presentacion-icono" → "res/GUI/menu/acerca-presentacion.svg#icono")
 *       · hijos = sub-items (solo grupo/subnivel)
 *   - Fragmentos: <article class="contenido"> con data-i18n-key="clave" para
 *     texto y data-i18n-img="clave" para imágenes (la clave guarda la URL).
 *     La imagen de la barra superior se declara en la raíz con
 *     data-i18n-img-titulo="clave" (opcional).
 *     Claves posicionales: titulo, parrafo1..N, subtitulo1..N, item1..N,
 *     enlace1..N, imagen1..N.
 *   - Las URLs de imágenes/íconos viven como VALOR de la clave en el i18n del
 *     idioma predeterminado; los demás idiomas las heredan por el fallback.
 *   - Rutas de img/a relativas a la raíz del sitio (se resuelven contra index.html).
 *
 * Nota: el breakpoint del panel se lee de la custom property CSS
 * --punto-corte-panel (definida en :root) para no duplicar el valor en JS/CSS.
 */
(() => {
  // ---------------------------------------------------------------
  // Referencias del DOM y estado
  // ---------------------------------------------------------------
  const body = document.body;
  const panel = document.getElementById('panel-lateral');
  const botonPanel = document.getElementById('boton-panel');
  const franjaMenu = document.getElementById('franja-menu');
  const lienzo = document.getElementById('lienzo');
  const barraSuperior = document.querySelector('.barra-superior');
  const hexagonoCentral = document.querySelector('.hexagono-central');
  const hexUserLogin = document.querySelector('.hex-user-login');
  const puntoCorte = getComputedStyle(document.documentElement).getPropertyValue('--punto-corte-panel').trim();
  const escritorio = window.matchMedia('(min-width: ' + puntoCorte + ')');
  const umbral = 40; // px de desplazamiento mínimo para reconocer un gesto de arrastre
  let gesto = null; // datos del arrastre en curso (pointerdown → pointermove)
  let suprimirClick = false; // descarta el click fantasma tras un gesto

  // Hexágonos del menú: ancho/ratio reales según los SVGs actuales del sitio.
  const recursosHex = {
    grupo: {
      url: 'res/GUI/hexagono_menu_item_grupo.svg#boton',
      viewBox: '0 0 37 41.000002'
    },
    subnivel: {
      url: 'res/GUI/hexagono_menu_item_subnivel.svg#boton',
      viewBox: '0 0 29.999999 33'
    },
    opcion: {
      url: 'res/GUI/hexagono_menu_item_final.svg#boton',
      viewBox: '0 0 27 30'
    }
  };

  // ---------------------------------------------------------------
  // Panel lateral: apertura/cierre e inert
  // ---------------------------------------------------------------
  // En pantallas compactas el panel oculto queda `inert` (no tabulable);
  // en escritorio (integrado) nunca es inert.
  function actualizarInert() {
    panel.inert = !escritorio.matches && !body.classList.contains('panel-abierto');
  }

  function cerrarPanel() {
    body.classList.remove('panel-abierto');
    botonPanel.setAttribute('aria-expanded', 'false');
    actualizarInert();
  }

  // ---------------------------------------------------------------
  // Menú: construcción del árbol a partir de menu.json
  // ---------------------------------------------------------------
  /** Crea el <svg class="hex"> de fondo para un tipo de nodo del menú. */
  function svgHex(tipo) {
    const recurso = recursosHex[tipo];
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'hex');
    svg.setAttribute('viewBox', recurso.viewBox);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', recurso.url);
    svg.appendChild(use);
    return svg;
  }

  /**
   * Crea el <button> de un ítem del menú (hex + ícono opcional + etiqueta i18n).
   * `nodo.icono` es una CLAVE i18n de "menu" que resuelve a la URL del SVG;
   * si la clave no resuelve, el ítem queda sin ícono (solo el hex).
   * Los ítems tipo `opcion` navegan al destino al hacer clic; los demás solo
   * despliegan/contraen sus hijos.
   */
  async function crearBotonItem(nodo) {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'item-menu item-' + nodo.tipo;
    boton.appendChild(svgHex(nodo.tipo));
    if (nodo.icono) {
      const urlIcono = await i18n.get('menu', nodo.icono);
      if (urlIcono) {
        const svgIcono = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svgIcono.setAttribute('class', 'item-icono');
        svgIcono.setAttribute('viewBox', recursosHex[nodo.tipo].viewBox);
        svgIcono.setAttribute('aria-hidden', 'true');
        svgIcono.setAttribute('focusable', 'false');
        const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        use.setAttribute('href', urlIcono);
        use.setAttribute('data-i18n-img', nodo.icono);
        svgIcono.appendChild(use);
        boton.appendChild(svgIcono);
      }
    }
    const etiqueta = document.createElement('span');
    etiqueta.className = 'item-etiqueta';
    etiqueta.setAttribute('data-i18n-key', nodo.texto);
    etiqueta.textContent = (await i18n.get('menu', nodo.texto)) || nodo.texto;
    boton.appendChild(etiqueta);
    if (nodo.tipo === 'opcion') {
      boton.addEventListener('click', () => seleccionarOpcion(nodo));
    }
    return boton;
  }
  /**
   * Crea un nodo del menú: grupos/subniveles devuelven un contenedor
   * .nodo-grupo con toggle de apertura; las opciones devuelven solo el botón.
   */
  async function crearItem(nodo) {
    if (nodo.tipo === 'grupo' || nodo.tipo === 'subnivel') {
      const contenedor = document.createElement('div');
      contenedor.className = 'nodo-grupo';
      const boton = await crearBotonItem(nodo);
      boton.setAttribute('aria-expanded', 'false');
      const submenu = document.createElement('div');
      submenu.className = 'submenu';
      if (nodo.hijos) await construirNodos(submenu, nodo.hijos);
      boton.addEventListener('click', () => {
        const abierto = contenedor.classList.toggle('abierto');
        boton.setAttribute('aria-expanded', String(abierto));
      });
      contenedor.appendChild(boton);
      contenedor.appendChild(submenu);
      elementoMenuPorTexto.set(nodo.texto, contenedor);
      return contenedor;
    }
    const boton = await crearBotonItem(nodo);
    elementoMenuPorTexto.set(nodo.texto, boton);
    return boton;
  }

  /** Añade una lista de nodos a un contenedor (recursivo). */
  async function construirNodos(contenedor, nodos) {
    for (const nodo of nodos) {
      contenedor.appendChild(await crearItem(nodo));
    }
  }

  // ---------------------------------------------------------------
  // Contenido: carga de fragmentos en el lienzo
  // ---------------------------------------------------------------
  let indiceTextoActual = null; // índice i18n del contenido visible (para re-aplicar al cambiar idioma)

  /**
   * Carga el fragmento `nodo.destino` en el lienzo y aplica su i18n.
   * Si el fetch falla (destino inexistente/offline) muestra content/404-content.html
   * y usa su propio índice de textos ("content/404-content").
   */
  /**
   * Comprueba si el HTML recibido es un fragmento de contenido válido
   * (raíz <article class="contenido">) y no una página HTML completa.
   * El hosting sirve index.html con 200 para rutas inexistentes (fallback
   * SPA), así que validamos por contenido además de por status HTTP.
   */
  function esFragmentoContenido(html) {
    if (/<\s*!doctype/i.test(html)) return false;
    if (/<\s*html[\s>]/i.test(html)) return false;
    if (/<\s*body[\s>]/i.test(html)) return false;
    return /<article\b[^>]*class="[^"]*\bcontenido\b/i.test(html);
  }

  async function mostrarContenido(nodo) {
    indiceTextoActual = nodo.destino.replace('.html', '');
    let html = null;
    try {
      const respuesta = await fetch(nodo.destino);
      if (!respuesta.ok) throw new Error('HTTP ' + respuesta.status);
      html = await respuesta.text();
      if (!esFragmentoContenido(html)) throw new Error('No es un fragmento de contenido.');
    } catch (error) {
      try {
        const respuesta = await fetch('content/404-content.html');
        if (!respuesta.ok) throw new Error('HTTP ' + respuesta.status);
        html = await respuesta.text();
        if (!esFragmentoContenido(html)) throw new Error('No es un fragmento de contenido.');
        indiceTextoActual = 'content/404-content';
      } catch (error2) {
        html = '<article class="contenido"><h2>Error</h2><p>No se pudo cargar el contenido.</p></article>';
      }
    }
    lienzo.innerHTML = html;
    aplicarTextos(indiceTextoActual, lienzo);
    aplicarTituloContenido(indiceTextoActual);
    lienzo.scrollTop = 0;
    lienzo.querySelectorAll('.login-form').forEach((form) => actualizarTogglePassword(form));
  }

  /**
   * Muestra en la barra superior la imagen de título de la página de contenido.
   * La página declara la clave i18n en su raíz con data-i18n-img-titulo; la URL
   * es el valor de esa clave en el i18n del contenido (el fallback de idioma ya
   * lo resuelve i18n). Sin atributo o sin valor, oculta la imagen (barra vacía).
   */
  async function aplicarTituloContenido(indice) {
    const img = barraSuperior.querySelector('.titulo-contenido');
    const raiz = lienzo.querySelector('[data-i18n-img-titulo]');
    const clave = raiz && raiz.getAttribute('data-i18n-img-titulo');
    const url = (indice && clave) ? await i18n.get(indice, clave) : null;
    if (!url) {
      img.removeAttribute('src');
      img.hidden = true;
      return;
    }
    img.src = url;
    img.hidden = false;
  }

  // ---------------------------------------------------------------
  // Login de demostración (content/user-login.html)
  // ---------------------------------------------------------------
  /**
   * Sincroniza el botón de mostrar/ocultar contraseña del formulario de login:
   * actualiza el type del input, aria-pressed, aria-label y el texto del botón,
   * todo traducido.
   */
  async function actualizarTogglePassword(form) {
    const boton = form.querySelector('.login-toggle');
    const input = form.querySelector('#login-password');
    if (!boton || !input) return;
    const visible = input.type === 'text';
    const [aria, texto] = await Promise.all([
      i18n.get('content/user-login', visible ? 'ocultarPassword' : 'mostrarPassword'),
      i18n.get('content/user-login', visible ? 'ocultarCorto' : 'mostrarCorto')
    ]);
    if (aria) boton.setAttribute('aria-label', aria);
    const span = boton.querySelector('.login-toggle-texto');
    if (span && texto) span.textContent = texto;
    boton.setAttribute('aria-pressed', String(visible));
  }

  // Delegación: toggle de contraseña (clic) y envío del formulario (validación
  // simulada con mensajes i18n; no hay backend).
  lienzo.addEventListener('click', (evento) => {
    const boton = evento.target.closest('.login-toggle');
    if (!boton) return;
    const form = boton.closest('.login-form');
    const input = form.querySelector('#login-password');
    if (!input) return;
    input.type = input.type === 'password' ? 'text' : 'password';
    actualizarTogglePassword(form);
  });

  lienzo.addEventListener('submit', async (evento) => {
    const form = evento.target.closest('.login-form');
    if (!form) return;
    evento.preventDefault();
    const usuario = form.querySelector('#login-usuario');
    const password = form.querySelector('#login-password');
    const mensaje = form.querySelector('.login-mensaje');
    if (!usuario || !password || !mensaje) return;
    const mostrar = async (clave) => {
      const texto = await i18n.get('content/user-login', clave);
      mensaje.textContent = texto || '';
      mensaje.hidden = false;
    };
    if (!usuario.value.trim()) {
      await mostrar('errorUsuario');
      usuario.focus();
      return;
    }
    if (!password.value) {
      await mostrar('errorPassword');
      password.focus();
      return;
    }
    await mostrar('errorCredenciales');
  });

  // ---------------------------------------------------------------
  // Formulario de contacto (content/contacto.html)
  // ---------------------------------------------------------------
  // Configuración general del sitio (config.json), cargada una sola vez.
  let configSitio = null;
  async function obtenerConfig() {
    if (configSitio) return configSitio;
    const respuesta = await fetch('config.json');
    if (!respuesta.ok) throw new Error('No se pudo cargar la configuración.');
    configSitio = await respuesta.json();
    return configSitio;
  }

  // Datos de EmailJS (service/template/public key) desde config.json.
  async function obtenerConfigEmailjs() {
    const config = await obtenerConfig();
    return config.emailjs || {};
  }

  /** Genera una marca de tiempo legible con fecha, hora y zona horaria local. */
  function generarTime() {
    const ahora = new Date();
    const zona = Intl.DateTimeFormat().resolvedOptions().timeZone || 'desconocida';
    const offsetMin = -ahora.getTimezoneOffset();
    const signo = offsetMin >= 0 ? '+' : '-';
    const abs = Math.abs(offsetMin);
    const offset = `UTC${signo}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
    const fecha = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short' }).format(ahora);
    const hora = new Intl.DateTimeFormat('es-AR', { timeStyle: 'medium' }).format(ahora);
    return `${fecha} ${hora} (${offset}, ${zona})`;
  }

  /** Envía el mensaje de contacto a través de EmailJS (API REST, sin CDN).
   *  Lanza un error si el envío falla. */
  async function enviarContacto(datos) {
    const emailjs = await obtenerConfigEmailjs();
    const respuesta = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: emailjs.serviceId,
        template_id: emailjs.templateId,
        user_id: emailjs.publicKey,
        template_params: datos,
      }),
    });
    if (!respuesta.ok) {
      throw new Error(`EmailJS respondió ${respuesta.status}`);
    }
  }

  lienzo.addEventListener('submit', async (evento) => {
    const form = evento.target.closest('.contacto-form');
    if (!form) return;
    evento.preventDefault();

    const motivo = form.querySelector('input[name="motivo"]:checked');
    const nombre = form.querySelector('#contacto-nombre');
    const organizacion = form.querySelector('#contacto-organizacion');
    const correo = form.querySelector('#contacto-correo');
    const mensaje = form.querySelector('#contacto-mensaje');
    const honeypot = form.querySelector('input[name="sitio"]');
    const aviso = form.querySelector('.contacto-mensaje');
    const botonEnviar = form.querySelector('button[type="submit"]');

    const mostrarError = async (clave, campo) => {
      aviso.textContent = (await i18n.get('content/contacto', clave)) || '';
      aviso.hidden = false;
      if (campo) campo.focus();
    };

    if (!motivo) return mostrarError('error-motivo');
    if (!nombre.value.trim()) return mostrarError('error-nombre', nombre);
    if (!correo.value.trim()) return mostrarError('error-correo', correo);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.value.trim())) return mostrarError('error-correo-formato', correo);
    if (!mensaje.value.trim()) return mostrarError('error-mensaje', mensaje);
    if (honeypot && honeypot.value) return; // bot: descartar en silencio

    // Estado "enviando…"
    if (botonEnviar) {
      botonEnviar.disabled = true;
      botonEnviar.textContent = (await i18n.get('content/contacto', 'enviando')) || '…';
    }

    let exito;
    try {
      await enviarContacto({
        motivo: motivo.value,
        nombre: nombre.value.trim(),
        organizacion: organizacion.value.trim(),
        correo: correo.value.trim(),
        mensaje: mensaje.value.trim(),
        time: generarTime(),
      });
      exito = true;
    } catch (error) {
      console.error('Error al enviar el contacto:', error);
      exito = false;
    }

    if (exito) {
      aviso.hidden = true;
      form.querySelectorAll('input, textarea, button').forEach((el) => { el.disabled = true; });
      const confirmacion = form.closest('article').querySelector('.contacto-confirmacion');
      if (confirmacion) {
        confirmacion.hidden = false;
        confirmacion.focus();
      }
    } else {
      await mostrarError('error-envio');
      if (botonEnviar) {
        botonEnviar.disabled = false;
        botonEnviar.textContent = (await i18n.get('content/contacto', 'boton-enviar')) || 'Enviar mensaje';
      }
    }
  });

  // "Enviar otro mensaje": resetea y vuelve a mostrar el formulario.
  lienzo.addEventListener('click', async (evento) => {
    const boton = evento.target.closest('[data-accion="contacto-reintentar"]');
    if (!boton) return;
    const articulo = boton.closest('article');
    const form = articulo?.querySelector('.contacto-form');
    const confirmacion = articulo?.querySelector('.contacto-confirmacion');
    if (!form || !confirmacion) return;
    form.reset();
    form.querySelectorAll('input, textarea, button').forEach((el) => { el.disabled = false; });
    const botonEnviar = form.querySelector('button[type="submit"]');
    if (botonEnviar) {
      botonEnviar.textContent = (await i18n.get('content/contacto', 'boton-enviar')) || 'Enviar mensaje';
    }
    confirmacion.hidden = true;
    form.querySelector('input, textarea')?.focus();
  });

  // Enlaces a fragmentos de contenido que no están en el menú (p. ej. la
  // política de privacidad), vía data-destino="content/...".
  lienzo.addEventListener('click', (evento) => {
    const enlace = evento.target.closest('[data-destino]');
    if (!enlace) return;
    mostrarContenido({ destino: enlace.getAttribute('data-destino') });
    marcarActual(null);
    cerrarPanel();
  });

  /** Carga un destino, marca la opción actual y cierra el panel (overlay). */
  function seleccionarOpcion(nodo) {
    mostrarContenido(nodo);
    marcarActual(nodo.texto);
    cerrarPanel();
  }

  // Hexágonos fijos del panel: central (inicio) y secundarios (login/bot).
  hexagonoCentral.addEventListener('click', () => {
    seleccionarOpcion({ destino: 'content/inicio.html', texto: 'Inicio' });
  });

  hexUserLogin.addEventListener('click', () => {
    seleccionarOpcion({ destino: 'content/user-login.html', texto: 'userLogin' });
  });

  // ---------------------------------------------------------------
  // Navegación configurable: carga de menu.json
  // ---------------------------------------------------------------
  let configMenu = [];
  const menuPorTexto = new Map();          // texto -> dato del nodo
  const elementoMenuPorTexto = new Map();  // texto -> DOM (opción: botón; grupo/subnivel: .nodo-grupo)
  const padreDeTexto = new Map();          // texto -> nodo padre
  let textoActual = null;                  // texto de la opción actual (aria-current)

  /** Indexa el árbol del menú por su clave `texto` y guarda el parentesco. */
  function indexarMenu(nodos, padre) {
    for (const nodo of nodos) {
      if (menuPorTexto.has(nodo.texto)) console.warn('menu.json: texto duplicado:', nodo.texto);
      menuPorTexto.set(nodo.texto, nodo);
      if (padre) padreDeTexto.set(nodo.texto, padre);
      if (nodo.hijos) indexarMenu(nodo.hijos, nodo);
    }
  }

  async function cargarNavegacion() {
    try {
      const respuesta = await fetch('menu.json');
      if (!respuesta.ok) throw new Error('HTTP ' + respuesta.status);
      configMenu = (await respuesta.json()).menu;
      indexarMenu(configMenu);
      await construirMenu();
    } catch (error) {
      console.error('No se pudo cargar la navegación:', error);
    }
  }

  /** (Re)construye el menú completo desde configMenu. */
  async function construirMenu() {
    franjaMenu.innerHTML = '';
    elementoMenuPorTexto.clear();
    await construirNodos(franjaMenu, configMenu);
  }

  /** Marca la opción actual con aria-current="page" (y limpia la anterior). */
  function marcarActual(texto) {
    elementoMenuPorTexto.get(textoActual)?.removeAttribute('aria-current');
    textoActual = texto;
    const el = elementoMenuPorTexto.get(texto);
    if (el) el.setAttribute('aria-current', 'page');
  }

  /** Devuelve el <button class="item-menu"> de un nodo (opción: él mismo; grupo/subnivel: su botón interno). */
  function botonDe(texto) {
    const el = elementoMenuPorTexto.get(texto);
    if (!el) return null;
    return el.classList.contains('item-menu') ? el : el.querySelector(':scope > .item-menu');
  }

  /** Expande todos los ancestros de un nodo para que quede visible en el menú. */
  function expandirAncestros(texto) {
    let p = padreDeTexto.get(texto);
    while (p) {
      const el = elementoMenuPorTexto.get(p.texto);
      if (el && !el.classList.contains('abierto')) {
        el.classList.add('abierto');
        el.querySelector(':scope > .item-menu')?.setAttribute('aria-expanded', 'true');
      }
      p = padreDeTexto.get(p.texto);
    }
  }

  /** En pantalla compacta, abre el panel (overlay) y actualiza el inert. */
  function abrirPanelCompacto() {
    if (escritorio.matches) return;
    // Este clic es navegación interna: no debe cerrar el panel recién abierto
    // (el listener de "clic fuera" en document lo consumirá).
    suprimirClick = true;
    if (body.classList.contains('panel-abierto')) return;
    body.classList.add('panel-abierto');
    botonPanel.setAttribute('aria-expanded', 'true');
    actualizarInert();
  }

  /** Desplaza el menú para dejar el ítem lo más arriba posible. */
  function desplazarAVista(texto) {
    elementoMenuPorTexto.get(texto)?.scrollIntoView({ block: 'start' });
  }

  /** Destello breve en el botón del menú (solo si el menú está visible). */
  function pulsar(texto) {
    const boton = botonDe(texto);
    if (!boton) return;
    if (!escritorio.matches && !body.classList.contains('panel-abierto')) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    boton.classList.add('pulsado');
    setTimeout(() => boton.classList.remove('pulsado'), 300);
  }

  /** Clon que apunta a una opción: navega, marca, expande ancestros y desplaza
   *  el menú hasta la opción (sin abrir el panel en compacto). */
  function referenciarOpcion(nodo, texto) {
    expandirAncestros(texto);
    mostrarContenido(nodo);
    marcarActual(texto);
    desplazarAVista(texto);
    pulsar(texto);
  }

  /** Clon que apunta a un grupo/subnivel: expande ancestros, deja el submenú
   *  siempre expandido (con parpadeo si ya lo estaba), lo resalta y lo sube. */
  function abrirRama(texto) {
    expandirAncestros(texto);

    const contenedor = elementoMenuPorTexto.get(texto);
    if (!contenedor) return;
    const boton = contenedor.querySelector(':scope > .item-menu');
    const estabaAbierto = contenedor.classList.contains('abierto');
    const reduceMovimiento = matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (estabaAbierto && !reduceMovimiento) {
      contenedor.classList.remove('abierto');
      boton?.setAttribute('aria-expanded', 'false');
      requestAnimationFrame(() => requestAnimationFrame(() => {
        contenedor.classList.add('abierto');
        boton?.setAttribute('aria-expanded', 'true');
      }));
    } else {
      contenedor.classList.add('abierto');
      boton?.setAttribute('aria-expanded', 'true');
    }

    abrirPanelCompacto();
    pulsar(texto);
    desplazarAVista(texto);
  }

  // Clones de ítems del menú dentro del contenido: data-menu-item="<texto>".
  lienzo.addEventListener('click', (evento) => {
    const clon = evento.target.closest('[data-menu-item]');
    if (!clon) return;
    const texto = clon.getAttribute('data-menu-item');
    const nodo = menuPorTexto.get(texto);
    if (!nodo) {
      console.warn('data-menu-item sin ítem de menú:', texto);
      return;
    }
    if (nodo.tipo === 'opcion' && nodo.destino) {
      referenciarOpcion(nodo, texto);
      return;
    }
    if (nodo.tipo === 'grupo' || nodo.tipo === 'subnivel') {
      abrirRama(texto);
      return;
    }
    console.warn('data-menu-item sin destino ni submenú:', texto);
  });

  // Botones internos que desplazan a una sección del propio contenido:
  // data-scroll-to="<id>". Son <button> (no generan vista previa de URL).
  lienzo.addEventListener('click', (evento) => {
    const boton = evento.target.closest('[data-scroll-to]');
    if (!boton) return;
    const id = boton.getAttribute('data-scroll-to');
    const destino = lienzo.querySelector('#' + CSS.escape(id));
    if (!destino) {
      console.warn('data-scroll-to sin destino en el contenido:', id);
      return;
    }
    const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
    destino.scrollIntoView({ behavior: reducido ? 'auto' : 'smooth' });
  });

  // ---------------------------------------------------------------
  // Panel: apertura por botón, cierre por clic fuera / Esc
  // ---------------------------------------------------------------
  botonPanel.addEventListener('click', () => {
    if (suprimirClick) {
      suprimirClick = false;
      return;
    }
    const abierto = body.classList.toggle('panel-abierto');
    botonPanel.setAttribute('aria-expanded', String(abierto));
    actualizarInert();
    if (abierto && !escritorio.matches) panel.focus();
  });

  document.addEventListener('click', (evento) => {
    if (suprimirClick) {
      suprimirClick = false;
      return;
    }
    if (!body.classList.contains('panel-abierto')) return;
    if (panel.contains(evento.target) || evento.target === botonPanel) return;
    cerrarPanel();
  });

  document.addEventListener('keydown', (evento) => {
    if (evento.key !== 'Escape') return;
    const estabaAbierto = body.classList.contains('panel-abierto');
    cerrarSelectorIdioma();
    if (estabaAbierto) {
      cerrarPanel();
      if (!escritorio.matches) botonPanel.focus();
    }
  });

  // ---------------------------------------------------------------
  // Gestos táctiles para abrir/cerrar el overlay
  // ---------------------------------------------------------------
  // Arrastre horizontal desde el panel o desde el botón lateral. Al detectar
  // desplazamiento se marca suprimirClick para evitar el click fantasma que el
  // navegador dispara sobre el ancestro común tras el arrastre.
  panel.addEventListener('pointerdown', (evento) => {
    if (escritorio.matches) return;
    if (evento.pointerType !== 'touch' && evento.button !== 0) return;
    if (evento.target.closest('.item-menu, .hex-secundario')) return;
    gesto = { x: evento.clientX, origen: 'panel' };
  });

  botonPanel.addEventListener('pointerdown', (evento) => {
    if (escritorio.matches) return;
    if (evento.pointerType !== 'touch' && evento.button !== 0) return;
    gesto = { x: evento.clientX, origen: 'franja' };
  });

  document.addEventListener('pointermove', (evento) => {
    if (!gesto) return;
    const delta = evento.clientX - gesto.x;
    if (Math.abs(delta) < umbral) return;
    if (gesto.origen === 'franja') {
      if (delta > 0) body.classList.add('panel-abierto');
    } else if (delta > 0) {
      body.classList.add('panel-abierto');
    } else {
      cerrarPanel();
    }
    gesto = null;
    suprimirClick = true;
    actualizarInert();
  });

  document.addEventListener('pointerup', () => {
    gesto = null;
  });

  document.addEventListener('pointercancel', () => {
    gesto = null;
  });

  // Al pasar a escritorio se fuerza el panel cerrado (integrado).
  escritorio.addEventListener('change', (evento) => {
    if (evento.matches) cerrarPanel();
  });

  // ---------------------------------------------------------------
  // i18n: textos del shell (index) y re-aplicación
  // ---------------------------------------------------------------
  /**
   * Aplica los textos del índice `index` al shell estático: título (h1 y
   * document.title), description (meta) y copyright. El token {anio} del
   * copyright se reemplaza por el año en curso.
   */
  async function aplicarTextosIndex() {
    const anioActual = String(new Date().getFullYear());
    const aplicar = async (clave, selector) => {
      const texto = await i18n.get('index', clave);
      if (!texto) return;
      const elemento = document.querySelector(selector);
      if (!elemento) return;
      elemento.textContent = texto.replace(/\{anio\}/g, anioActual);
    };
    await aplicar('copyright', '.copyright');
    const titulo = await i18n.get('index', 'titulo');
    if (titulo) document.title = titulo;
    const descripcion = await i18n.get('index', 'description');
    const metaDescripcion = document.querySelector('meta[name="description"]');
    if (descripcion && metaDescripcion) metaDescripcion.setAttribute('content', descripcion);
    const textoIdioma = document.querySelector('#boton-idioma .texto');
    if (textoIdioma) textoIdioma.textContent = i18n.idiomaActivo.toUpperCase();
  }

  /**
   * Aplica las traducciones de un índice a los elementos con data-i18n-key,
   * data-i18n-key-html o data-i18n-img dentro de un contenedor.
   * - data-i18n-key="clave": escribe los atributos de data-i18n-atributo, o el texto.
   * - data-i18n-key-html="clave": inserta el texto como HTML (innerHTML).
   * - data-i18n-img="clave": escribe la URL de la imagen (src en <img>, href en <use>/<image>).
   */
  function aplicarTextos(indice, contenedor) {
    if (!contenedor) return;
    contenedor.querySelectorAll('[data-i18n-key], [data-i18n-img], [data-i18n-key-html]').forEach((elemento) => {
      const claveImagen = elemento.getAttribute('data-i18n-img');
      if (claveImagen) {
        i18n.get(indice, claveImagen).then((url) => {
          if (!url) return;
          const atributo = elemento.tagName.toLowerCase() === 'img' ? 'src' : 'href';
          elemento.setAttribute(atributo, url);
        });
      }
      const claveHtml = elemento.getAttribute('data-i18n-key-html');
      const clave = claveHtml || elemento.getAttribute('data-i18n-key');
      if (!clave) return;
      const atributos = (elemento.getAttribute('data-i18n-atributo') || '').split(' ').filter(Boolean);
      i18n.get(indice, clave).then((texto) => {
        if (!texto) return;
        if (atributos.length) {
          atributos.forEach((atributo) => elemento.setAttribute(atributo, texto));
        } else if (claveHtml) {
          elemento.innerHTML = texto;
        } else {
          elemento.textContent = texto;
        }
      });
    });
  }

  // ---------------------------------------------------------------
  // Selector de idioma
  // ---------------------------------------------------------------
  const botonIdioma = document.getElementById('boton-idioma');
  const opcionesIdioma = document.getElementById('opciones-idioma');

  function cerrarSelectorIdioma() {
    opcionesIdioma.hidden = true;
    botonIdioma.setAttribute('aria-expanded', 'false');
  }

  /** Marca visualmente la opción de idioma activa. */
  function marcarIdiomaActivo() {
    opcionesIdioma.querySelectorAll('.opcion-idioma').forEach((opcion) => {
      opcion.classList.toggle('activo', opcion.getAttribute('data-idioma') === i18n.idiomaActivo);
    });
  }

  botonIdioma.addEventListener('click', () => {
    marcarIdiomaActivo();
    opcionesIdioma.hidden = !opcionesIdioma.hidden;
    botonIdioma.setAttribute('aria-expanded', String(!opcionesIdioma.hidden));
  });

  // Al elegir un idioma se re-aplican los textos sin reconstruir el árbol del
  // menú: se conservan submenús abiertos, scroll y contenido visible.
  opcionesIdioma.querySelectorAll('.opcion-idioma').forEach((opcion) => {
    opcion.addEventListener('click', async () => {
      const idioma = opcion.getAttribute('data-idioma');
      if (idioma !== i18n.idiomaActivo) {
        await i18n.setIdioma(idioma);
        aplicarTextos('menu', franjaMenu);
        await aplicarTextosIndex();
        aplicarTextos('GUI', document.body);
        aplicarFondoHexCentral();
        if (indiceTextoActual) {
          aplicarTextos(indiceTextoActual, lienzo);
          aplicarTituloContenido(indiceTextoActual);
          lienzo.querySelectorAll('.login-form').forEach((form) => actualizarTogglePassword(form));
        }
      }
      cerrarSelectorIdioma();
      marcarIdiomaActivo();
    });
  });

  document.addEventListener('click', (evento) => {
    if (opcionesIdioma.hidden) return;
    if (evento.target.closest('.selector-idioma')) return;
    cerrarSelectorIdioma();
  });

  // ---------------------------------------------------------------
  // Animaciones del hexágono central
  // ---------------------------------------------------------------
  const capaAnimacion = document.querySelector('.hex-animacion');
  const cacheSvgAnimacion = new Map(); // URL -> texto SVG
  const cacheEsSvg = new Map();        // URL -> boolean (es un SVG válido)

  /** Config de animación desde config.json (ruta de la playlist + timeout). */
  async function obtenerConfigAnimacion() {
    const config = await obtenerConfig();
    const anim = config.animation || {};
    return {
      playlist: anim.playlist || '/res/anim/playlist.json',
      timeout: typeof anim.timeout === 'number' ? anim.timeout : 7,
    };
  }

  /** Comprueba (cacheando) si una URL responde con un SVG válido. */
  async function esSvg(url) {
    if (cacheEsSvg.has(url)) return cacheEsSvg.get(url);
    let resultado = false;
    try {
      const respuesta = await fetch(url);
      if (respuesta.ok) {
        const tipo = (respuesta.headers.get('Content-Type') || '').toLowerCase();
        if (tipo.includes('svg')) {
          resultado = true;
        } else {
          const texto = await respuesta.text();
          resultado = /^\s*(<\?xml[^>]*\?>\s*)?<svg[\s>]/i.test(texto);
        }
      }
    } catch (error) {
      resultado = false;
    }
    cacheEsSvg.set(url, resultado);
    return resultado;
  }

  /**
   * Resuelve el path de un recurso SVG con el fallback i18n:
   * idioma activo → idioma predeterminado → base (sin sufijo).
   * Usado por las animaciones del hexágono central y por su fondo.
   */
  async function resolverPathI18n(path) {
    const coincidencia = path.match(/\.[^.]+$/);
    const base = coincidencia ? path.slice(0, -coincidencia[0].length) : path;
    const ext = coincidencia ? coincidencia[0] : '';
    const candidatos = [];
    if (i18n.idiomaActivo) candidatos.push(`${base}_${i18n.idiomaActivo}${ext}`);
    if (i18n.idiomaPredeterminado && i18n.idiomaPredeterminado !== i18n.idiomaActivo) {
      candidatos.push(`${base}_${i18n.idiomaPredeterminado}${ext}`);
    }
    candidatos.push(path);
    for (const candidato of candidatos) {
      if (await esSvg(candidato)) return candidato;
    }
    throw new Error('Ninguna versión SVG disponible para ' + path);
  }

  /** Aplica el fondo del hexágono central según el idioma (con fallback). */
  async function aplicarFondoHexCentral() {
    const useFondo = document.querySelector('.hex-fondo use');
    if (!useFondo) return;
    try {
      const path = await resolverPathI18n('res/GUI/hexagono_central_fondo.svg');
      useFondo.setAttribute('href', path + '#hexagono');
    } catch (error) {
      console.warn('Fondo del hexágono central no disponible:', error);
    }
  }

  /** Carga (cacheando) el texto SVG de una URL. */
  async function cargarSvgAnimacion(url) {
    if (cacheSvgAnimacion.has(url)) return cacheSvgAnimacion.get(url);
    const respuesta = await fetch(url);
    if (!respuesta.ok) throw new Error('No se pudo cargar ' + url);
    const texto = await respuesta.text();
    cacheSvgAnimacion.set(url, texto);
    return texto;
  }

  /** Resuelve cuando termina la animación (SMIL/CSS) o vence el timeout. */
  function esperarFinAnimacion(svg, timeoutSegundos) {
    return new Promise((resolve) => {
      let resuelto = false;
      const fin = () => {
        if (!resuelto) {
          resuelto = true;
          resolve();
        }
      };
      svg.addEventListener('endEvent', fin);
      svg.addEventListener('animationend', fin);
      setTimeout(fin, timeoutSegundos * 1000);
    });
  }

  const dormir = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  /** Muestra una animación en la capa del hexágono central. */
  async function reproducirAnimacion(item, timeout) {
    const url = await resolverPathI18n(item.path);
    const texto = await cargarSvgAnimacion(url);
    capaAnimacion.innerHTML = texto;
    const svg = capaAnimacion.querySelector('svg');
    if (!svg) return;
    await esperarFinAnimacion(svg, timeout);
  }

  /** Loop continuo de la playlist de animaciones. */
  async function iniciarLoopAnimaciones() {
    try {
      const cfg = await obtenerConfigAnimacion();
      const respuesta = await fetch(cfg.playlist);
      if (!respuesta.ok) throw new Error('No se pudo cargar la playlist de animaciones.');
      const datos = await respuesta.json();
      const delay = typeof datos.delay === 'number' ? datos.delay : 0;
      const playlist = datos.playlist || [];
      if (!playlist.length) return;

      const cooldownFallo = 1; // segundos si una animación no está disponible
      const pausaMinima = 0.1; // segundos mínimos entre iteraciones (cede al event loop)

      while (true) {
        for (const item of playlist) {
          if (!item || item.tipo !== 'SVG' || !item.path) continue;
          let fallo = false;
          try {
            await reproducirAnimacion(item, cfg.timeout);
          } catch (error) {
            fallo = true;
            console.warn('Animación no disponible:', item.path, error);
          }
          capaAnimacion.innerHTML = '';
          const pausa = fallo ? cooldownFallo : Math.max(delay, pausaMinima);
          await dormir(pausa * 1000);
        }
      }
    } catch (error) {
      console.error('No se pudo iniciar las animaciones:', error);
    }
  }

  // ---------------------------------------------------------------
  // Arranque
  // ---------------------------------------------------------------
  // Se espera a que i18n inicialice antes de cargar navegación y contenido
  // inicial, para que la traducción de arranque aplique el idioma correcto.
  i18n.iniciar().then(() => {
    cargarNavegacion();
    aplicarTextosIndex();
    aplicarTextos('GUI', document.body);
    marcarIdiomaActivo();
    mostrarContenido({ destino: 'content/inicio.html', texto: 'Inicio' });
    aplicarFondoHexCentral();
    iniciarLoopAnimaciones();
  });
})();