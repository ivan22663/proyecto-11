# 🌾 Compadre del Campo

IA para personas que tienen o quieren tener animales del campo (vacas, caballos, cerdos, cabras, ovejas y gallinas). La persona escribe qué animal tiene y de qué **raza** es, y la respuesta se adapta a esa raza. Usa la API gratuita de Google Gemini y la página está hecha con **Vue 3 + Vite**.

## Lo que puede hacer

- **Respuestas según la raza**: no es lo mismo una Holstein que una Brahman.
- **Foto del animal**: envías una foto (botón de cámara, pegar con Ctrl+V o arrastrar) y te dice qué raza parece, cómo ve al animal y qué recomienda.
- **Dictar con la voz** (botón del micrófono) y **escuchar la respuesta** en voz alta.
- **Detener** una respuesta a la mitad, **copiarla** o pedir **otra respuesta**.
- Las conversaciones **se guardan en una base de datos** (SQLite, en `datos/compadre.db`), con sus fotos. En el panel **"Tus conversaciones"** puedes abrir, buscar, renombrar y borrar las anteriores.
- **Modo claro y oscuro**, y diseño para celular.
- Preguntas de ejemplo por categoría (vacas, caballos, cerdos, cabras y ovejas, gallinas, empezar).

## Cómo ponerlo a funcionar

1. Consigue tu API key gratis en https://aistudio.google.com/apikey (solo necesitas una cuenta de Google).
2. Copia `.env.example` como `.env` y pega tu key:
   ```
   GEMINI_API_KEY=tu-key
   ```
3. Instala y arranca:
   ```
   npm install
   npm start
   ```
4. Abre http://localhost:3000

### Mientras programas

`npm run dev` arranca el servidor y Vite juntos. Abre http://localhost:5173: los cambios en los archivos `.vue` se ven al instante.

> Nunca subas el archivo `.env` a internet ni pongas la key en el código de la página: cualquiera podría usarla. Por eso la key solo vive en el servidor (`server.js`).

## Fichas de razas (el "cerebro", etapa 1)

- En `fichas/razas.json` hay **57 fichas** de razas (vacas, caballos, cerdos, cabras, ovejas y gallinas) con peso, aptitud, clima, producción, alimentación, salud, manejo, ventajas, desventajas y **en qué zonas de Colombia se usan**.
- Cuando una pregunta nombra una raza (con o sin tildes, por ejemplo "charolés" o "Romosinuano"), el servidor le pasa su ficha a la IA y le pide usarla como fuente principal. Si la pregunta no nombra raza ("¿y cuánta agua toma?"), usa la raza de la que se venía hablando.
- Debajo de cada respuesta aparece **"Respuesta basada en la ficha de: …"**; al tocarla se abre la ficha completa. El botón **📚 Razas** abre el catálogo con buscador.
- **Para agregar o corregir una raza**, edita `fichas/razas.json` y reinicia la app. En `alias` van las formas en que la gente puede escribir la raza (en minúscula y sin tildes).
- ⚠️ Los datos son rangos de referencia general. Antes de usar la app con el público, revísalos con fuentes oficiales (ICA, Agrosavia, asociaciones de criadores).

## Biblioteca de documentos (el "cerebro", etapa 2)

- Copia **PDF, .txt o .md** en la carpeta `biblioteca/`. La app los lee sola en unos segundos (también al arrancar): los divide en fragmentos de ~1.000 letras y le saca a cada uno una "huella" con Google (`gemini-embedding-001`, gratis). Todo queda en la base de datos.
- En cada pregunta, la app busca los fragmentos más parecidos (hasta 4) y se los pasa a la IA, que **cita la fuente** con números: "dos ordeños al día [1]".
- Debajo de la respuesta aparece **📄 Fuentes** con el título del documento y la página; al tocarla se abre el PDF en esa página.
- En **📚 Fuentes → Documentos** ves qué documentos hay y si quedaron listos.
- Para que se vea bien el nombre, el autor y el año, copia `biblioteca/fuentes.ejemplo.json` como `biblioteca/fuentes.json` y llénalo.
- Si borras un archivo de la carpeta, también sale de la biblioteca. Si lo cambias, se vuelve a leer.
- ⚠️ Los PDF **escaneados** (fotos de páginas) no tienen texto: hay que pasarlos antes por un programa de OCR.
- ⚠️ Usa documentos confiables y que tengas permiso de usar.
- Los PDF **no se suben al repositorio** (tienen sus propias licencias). Para tener los mismos 11 manuales, descárgalos de los enlaces que están en `biblioteca/fuentes.json` y guárdalos en `biblioteca/` con el nombre de archivo que aparece ahí.
- Orden de confianza para la IA: **documentos de la biblioteca > fichas de razas > su conocimiento general**.

## Base de datos

- Se usa **SQLite**, que ya viene incluido en Node (no hay que instalar nada). El archivo se crea solo en `datos/compadre.db` la primera vez que arrancas la app.
- Tablas: `conversaciones` (título y fechas) y `mensajes` (pregunta o respuesta, foto si hay, y si fue error o se detuvo).
- **No hay cuentas de usuario**: cada navegador recibe un código al azar y solo ve sus propias conversaciones. Si borras los datos del navegador o entras desde otro, empiezas con el historial vacío.
- Para hacer una copia de seguridad, detén la app y copia la carpeta `datos`. Para borrar todo, detén la app y elimina esa carpeta.

## Archivos

- `server.js`: servidor que habla con Gemini y guarda los mensajes. Aquí están las instrucciones de la IA (`SYSTEM_PROMPT`), los modelos de respaldo (`MODELOS`) y el límite de preguntas por minuto.
- `db.js`: base de datos (crear tablas, guardar y leer conversaciones).
- `razas.js` y `fichas/razas.json`: fichas de razas y detección de la raza en la pregunta.
- `biblioteca.js`: lee los documentos de `biblioteca/`, los indexa y busca fragmentos para cada pregunta.
- `client/src/components/FichasRazas.vue`: catálogo de razas y ventana de cada ficha.
- `client/src/components/Historial.vue`: panel "Tus conversaciones".
- `client/src/components/Bienvenida.vue`: pantalla de bienvenida con el botón para abrir la IA.
- `client/src/components/Chat.vue`: pantalla del chat y preguntas de ejemplo.
- `client/src/components/Entrada.vue`: caja de texto con foto y micrófono.
- `client/src/components/Mensaje.vue`: cada mensaje, con copiar, escuchar y otra respuesta.
- `client/src/composables/useChat.js`: envío de preguntas, abrir/borrar/renombrar conversaciones, detener.
- `client/src/style.css`: colores (modo claro y oscuro) y tipografía.
