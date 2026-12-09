/*
 * i18n.js — Internacionalización de www.ferol.dev
 *
 * Expone un objeto global `window.i18n` con el mecanismo de traducción del sitio.
 * Debe cargarse antes que main.js.
 *
 * Convención de archivos:
 *   i18n/[indice]_[idioma].json   con idioma ∈ {es, en, pt}
 *   - `indice` reproduce la ruta del contenido sin extensión
 *     (ej. content/proyectos/web/sitios.html → i18n/content/proyectos/web/sitios_es.json)
 *     o es un ámbito fijo: GUI (tooltips/labels de la interfaz), index (título,
 *     description, copyright), menu (nombres e íconos de las opciones del menú).
 *   - Las claves pueden contener texto o URLs de imágenes/íconos. La aplicación
 *     de una URL en el DOM la realiza main.js mediante data-i18n-img.
 *   - El fallback en cascada aplica igual a textos y a URLs de imágenes.
 *
 * Resolución del idioma activo (en este orden de prioridad):
 *   1. localStorage (clave `ferol.dev.idioma`)
 *   2. idioma del navegador (navigator.languages, normalizado a es/en/pt)
 *   3. `languageDefault` de config.json
 *
 * Fallback en cascada: el idioma predeterminado se carga primero como base y el
 * idioma activo sobrescribe. Si una clave no existe, `get` devuelve undefined y
 * el llamador decide (normalmente conserva el texto HTML de fallback).
 *
 * Marcadores en HTML (atributos estándar data-*):
 *   data-i18n-key="clave"            → reemplaza el textContent del elemento
 *   data-i18n-atributo="title aria"  → reemplaza esos atributos en lugar del texto
 *   data-i18n-img="clave"            → reemplaza la URL de la imagen
 *                                      (src en <img>, href en <use>/<image>)
 */
(() => {
  const idiomasSoportados = ['es', 'en', 'pt'];
  const clavePersistencia = 'ferol.dev.idioma';

  const i18n = {
    idiomaActivo: null,          // idioma en uso
    idiomaPredeterminado: null,  // idioma base (config.json)
    cache: {},                   // indice -> datos ya cargados (evita re-fetch)
    promesasEnVuelo: {},         // indice -> promesa de carga en curso (deduplica fetches simultáneos)

    /** Idioma guardado en localStorage, o null si no existe o no está soportado. */
    idiomaPersistido() {
      try {
        const idioma = localStorage.getItem(clavePersistencia);
        return idiomasSoportados.includes(idioma) ? idioma : null;
      } catch (error) {
        return null;
      }
    },

    /** Primer idioma soportado de las preferencias del navegador, o null. */
    idiomaNavegador() {
      const preferencias = navigator.languages && navigator.languages.length
        ? navigator.languages
        : [navigator.language];
      for (const preferencia of preferencias) {
        const base = String(preferencia).split('-')[0].toLowerCase();
        if (idiomasSoportados.includes(base)) return base;
      }
      return null;
    },

    /**
     * Inicializa idiomaPredeterminado (desde config.json) e idiomaActivo.
     * Llamar una vez al arranque, antes de usar get()/aplicar textos.
     */
    async iniciar() {
      let predeterminado = 'es';
      try {
        const respuesta = await fetch('config.json');
        if (respuesta.ok) {
          const config = await respuesta.json();
          predeterminado = config.languageDefault || 'es';
        }
      } catch (error) {
        console.error('No se pudo cargar la configuración:', error);
      }
      this.idiomaPredeterminado = predeterminado;
      this.idiomaActivo = this.idiomaPersistido() || this.idiomaNavegador() || predeterminado;
    },

    /**
     * Carga y cachea los datos de un índice (predeterminado como base + activo).
     * Devuelve el objeto de claves. Seguro llamarlo en paralelo: las cargas
     * simultáneas del mismo índice se deduplican con promesasEnVuelo.
     */
    async cargar(indice) {
      if (this.cache[indice]) return this.cache[indice];
      if (this.promesasEnVuelo[indice]) return this.promesasEnVuelo[indice];
      const promesa = (async () => {
        const datos = {};
        const cargarArchivo = async (idioma) => {
          try {
            const respuesta = await fetch('i18n/' + indice + '_' + idioma + '.json');
            if (respuesta.ok) Object.assign(datos, await respuesta.json());
          } catch (error) {}
        };
        // El predeterminado primero (base); el activo sobrescribe. Invertir este
        // orden rompe el cambio de idioma (el activo dejaría de tener prioridad).
        await cargarArchivo(this.idiomaPredeterminado);
        if (this.idiomaActivo !== this.idiomaPredeterminado) {
          await cargarArchivo(this.idiomaActivo);
        }
        this.cache[indice] = datos;
        delete this.promesasEnVuelo[indice];
        return datos;
      })();
      this.promesasEnVuelo[indice] = promesa;
      return promesa;
    },

    /** Traducción de una clave de un índice (undefined si no existe). */
    async get(indice, clave) {
      const datos = await this.cargar(indice);
      return datos[clave];
    },

    /**
     * Cambia el idioma activo, limpia las cachés y lo persiste en localStorage.
     * El llamador es responsable de re-aplicar los textos visibles.
     */
    async setIdioma(idioma) {
      this.idiomaActivo = idioma;
      this.cache = {};
      this.promesasEnVuelo = {};
      try {
        localStorage.setItem(clavePersistencia, idioma);
      } catch (error) {}
    }
  };

  window.i18n = i18n;
})();