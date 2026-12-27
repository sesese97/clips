# ClipSese Studio

Editor en español para convertir grabaciones deportivas en clips cortos. El proyecto nuevo está en `studio/`. El directorio anterior se conserva sin cambios. Esta rama no activa servicios de cómputo ni despliegues de pago.

## Uso

1. Selecciona una grabación desde tu dispositivo o abre un enlace de YouTube o un VOD de Twitch. Trabaja solo con material que puedas editar. El enlace permite consultar el reproductor y, cuando YouTube los ofrece, los subtítulos públicos. Si el reproductor no comunica la duración, indícala manualmente.
2. Elige Análisis NFL, Podcast o Pack opening. Puedes priorizar jugadores y frases con una lista separada por comas. Whisper transcribe en español, inglés o detección automática. Su primer uso requiere conexión para obtener el modelo.
3. En **Momentos**, pulsa **Buscar con IA**. Deja el campo vacío para usar el perfil o escribe una idea, por ejemplo «mi reacción al sacar una carta firmada». Pulsa el tiempo de la sugerencia para escucharla. **Usar momento** sustituye el montaje y **Añadir** conserva lo anterior.
4. En **Cortar por texto**, busca un nombre, un apellido o una frase. Con **Jugador** y **Equipo** se despliegan los nombres detectados. **Carta** y **Reacción** filtran por lo que se dice. Los contadores indican cuántas frases hay en cada categoría. También puedes usar **Diccionario NFL** para saltar a un nombre.
5. Toca la primera y la última palabra o pulsa **Elegir frase**. Para seleccionar una sola palabra, tócala dos veces. **Oír** permite revisarla. **Crear clip** reemplaza el montaje y **Añadir** une otro fragmento de cualquier minuto. **Quitar** excluye el intervalo marcado del montaje. Si filtras el texto y eliges extremos de dos frases, se incluye todo el audio intermedio. Usa **Ver clip** para comprobar el resultado y **Deshacer** para revertir el último corte. Puedes reordenar hasta 60 tramos de tres minutos en total.
6. Para cortar a mano, mueve el cursor del original, pulsa **Fijar inicio**, avanza y pulsa **Fijar fin**. Comprueba los límites con **Probar tramo**. **Dividir** separa dos partes y conserva ambas. Para descartar una pausa pulsa **Marcar inicio del hueco**, sitúate al final de la pausa y pulsa **Quitar de … a aquí**. El cursor puede salir del tramo al buscar contenido en el original. **Ver montaje** reproduce la selección desde su inicio.
7. En **Diseño**, elige una zona y arrastra el recuadro numerado. El panel muestra la composición con título, subtítulos y hasta nueve imágenes. En el perfil de cartas puedes intercambiar la cara y las cartas. Los enlaces usan una referencia fija o una guía si no hay acceso a los fotogramas. Con **Ver con la pestaña** en navegadores compatibles se puede compartir solo la imagen del reproductor para revisar el diseño.
8. Pulsa **Descargar clip** en la cabecera, debajo del montaje o en la vista previa de **Diseño**. Al terminar podrás guardar el archivo o compartirlo en los dispositivos compatibles. El botón **Descargar MP4** permite repetir la descarga mientras siga abierta la sesión.

## Descargar desde un enlace

El reproductor de YouTube o Twitch permite elegir los tiempos. Para generar el archivo se necesita el video completo en el dispositivo. Si solo tienes el enlace, entra a **Descargar clip**. Ahí se indican la duración y el número de tramos.

- En [YouTube Studio](https://studio.youtube.com/) abre **Contenido** y elige **⋮ → Descargar** en tu video. En la app de Studio para iPhone y iPad usa **Guardar en el dispositivo**. La disponibilidad y la resolución dependen de YouTube.
- En [Twitch](https://dashboard.twitch.tv/) busca la descarga de tu directo en **Contenido → Productor de video**, si está disponible.

Vuelve con el video completo a la misma pestaña. Pulsa **Elegir video y crear MP4** o arrastra el archivo al cuadro de descarga. Se conservan el orden de los cortes, el título, el encuadre, las imágenes y los subtítulos que ya estén preparados en el editor. Para revisar el video o generar subtítulos antes de exportar, pulsa **Vincular original**. Con el video vinculado, puedes crear varios clips en la misma sesión.

La exportación se hace en el dispositivo, sin subir el original, compartir la pantalla ni reproducir el montaje en tiempo real. El editor lee los tramos elegidos y prepara un único MP4 H.264 a 30 fps con AAC estéreo a 48 kHz si hay pista de audio. Al exportar desde el cuadro de descarga no se vuelve a analizar todo el directo. La cancelación conserva la edición. Si el navegador no puede codificar MP4 y admite WebM, puedes elegir WebM. El tiempo de procesamiento depende del dispositivo, resolución y material.

Para recuperar cortes anteriores pega el enlace de **Enlace de mis cortes** en el campo inicial. Los enlaces antiguos incluyen los tiempos, el título y el perfil. Los enlaces más recientes conservan además el encuadre, la resolución, la proporción y el estilo de los textos. Las imágenes y correcciones de subtítulos solo están disponibles en la pestaña original.

## Cómo obtener el texto

El buscador de **Cortar por texto** permanece disponible mientras llegan las frases. YouTube puede mostrar subtítulos en el reproductor y entregar una pista vacía a la aplicación. Se comprueban las frases incluidas en la página y las pistas de subtítulos disponibles, con prioridad para el idioma elegido. Si la plataforma restringe la lectura, el editor lo indica.

- En Chrome de escritorio compatible, pulsa **Transcribir desde** y selecciona la pestaña de ClipSese con el audio activado. Se requiere tu permiso. Se comprueba la identidad de la pestaña antes de procesar el audio. Whisper trabaja en el dispositivo con bloques de hasta doce segundos mientras reproduces el video. Los saltos producen huecos en la transcripción. Pulsa **Detener** para terminar las últimas frases y usar la búsqueda por IA.
- Con una grabación local puedes activar la transcripción automática. Para directos largos también puedes desactivarla, elegir los cortes y usar **Solo el montaje**. Los archivos SRT y VTT son opcionales y se encuentran en **Más opciones de subtítulos**. Sus tiempos por palabra son estimados. El nivel de audio ayuda a distinguir los silencios de los huecos de texto.
- Para ofrecer el lector de YouTube opcional prepara el paquete en `studio/` antes de compilar. Ejecuta `python3 reader/package.py https://editor.example.org` sustituyendo el dominio por el origen HTTPS del editor. El ZIP se genera en `public/` y es específico de cada instalación. No se incluye en Git. En Chrome de escritorio descomprime el ZIP, abre Administrar extensiones, activa el modo de desarrollador y selecciona Cargar descomprimida. Abre el editor en una pestaña nueva. Al analizar un enlace sin texto, el lector abre ese video en YouTube y busca su panel **Mostrar transcripción**. Sus permisos abarcan el sitio configurado y YouTube. No pide contraseñas, historial ni cookies. Solo devuelve al editor las frases visibles del panel y los tiempos. El resultado depende de la disponibilidad del panel y de la interfaz de YouTube. Los tiempos por palabra se estiman. Puede desinstalarse desde Extensiones.

Las pruebas automáticas del lector y la entrada de audio utilizan ejemplos simulados. El selector de pestaña, el acceso al panel real y la disponibilidad de cada video dependen del navegador y la plataforma.

## Datos y límites

La detección rápida combina reglas por perfil, contexto de las frases, volumen y un diccionario de nombres. La búsqueda opcional por significado utiliza [multilingual-e5-small](https://huggingface.co/Xenova/multilingual-e5-small) en el navegador. La primera descarga ronda los 135 MB. Compara los fragmentos de la transcripción con la descripción y ejemplos del perfil, penaliza saludos y despedidas y reduce los solapamientos. El video y la transcripción no se envían al proveedor del modelo. En dispositivos con poca memoria se puede seguir con la detección rápida. Revisa el resultado, especialmente al alternar idiomas. No hay seguimiento automático de rostros, detección visual de cartas ni puntuación de viralidad. Los nombres proceden de la lista pública de [Sleeper](https://api.sleeper.app/v1/players/nfl) y de un glosario complementario. Son referencias ortográficas que incluyen jugadores históricos y prospectos. No indican la plantilla vigente.

La página procesa los archivos localmente. El navegador puede almacenar el modelo en caché y los términos añadidos se guardan en el almacenamiento local. La aplicación no guarda proyectos, videos ni transcripciones en una base de datos. Solo al abrir un enlace se consulta su plataforma. El enlace opcional para continuar en otro dispositivo contiene la identificación del video, perfil, cortes, título y ajustes de diseño en el fragmento de la URL. Quien reciba esa URL puede leer esa información. Las imágenes y correcciones manuales se quedan en la pestaña actual. El navegador puede suspender procesos largos en segundo plano. Mantén la pestaña visible al exportar.

## Desarrollo

Usa Node.js 22.13 o posterior en `studio/`. Ejecuta `npm ci --ignore-scripts`, `npm test` y `npm run dev`. Para verificar la compilación, ejecuta `npm run build` y `npm run preview`. Los dos comandos de servidor escuchan en la interfaz local y proporcionan la lectura de metadatos bajo `/engine/source`. Un alojamiento estático por sí solo permite editar archivos y abrir los reproductores, aunque no proporciona esa ruta. La edición privada alojada tiene una muestra sintética que se omite en esta copia pública. Los recursos de terceros y sus licencias se preparan con `assets.mjs`.

## Motor experimental independiente

La carpeta `motor/` contiene la prueba opcional de FFmpeg y faster-whisper. La interfaz publicada funciona sin este proceso y no le envía archivos. No hace falta configurarlo para usar el editor. Las fuentes remotas dependen de que la plataforma permita leer los medios. Si solo hay audio se puede analizar la voz, pero se necesita el video para renderizar.

Para probar esa carpeta de forma aislada se requieren Python 3.12, FFmpeg con libx264 y libass, DejaVu Sans y un entorno virtual con `pip install -r requirements.txt httpx`. Ejecuta `python -m unittest discover -s tests -v` dentro de `motor/`. Las pruebas producen audio y video sintéticos en un directorio temporal. Fuera de las pruebas el servicio exige el secreto de entorno `CLIP_TOKEN` de al menos 32 caracteres y una sola instancia. Los trabajos usan memoria y espacio temporal hasta cerrarse. La limpieza predeterminada vence tras 35 minutos de inactividad o 6 horas totales. No incluye credenciales, contenidos del canal ni un despliegue automático.

