# ClipSese Studio

Editor en español para convertir grabaciones deportivas en clips cortos. El proyecto nuevo está en `studio/`. El directorio anterior se conserva sin cambios. Esta rama no activa servicios de cómputo ni despliegues de pago.

## Uso

1. Selecciona una grabación desde tu dispositivo o abre un enlace de YouTube o un VOD de Twitch. Trabaja solo con material que puedas editar. El enlace permite consultar el reproductor y, cuando YouTube los ofrece, los subtítulos públicos. Si el reproductor no comunica la duración, indícala manualmente.
2. Elige Análisis NFL, Podcast o Pack opening. Puedes priorizar jugadores y frases con una lista separada por comas. Whisper transcribe en español, inglés o detección automática. Su primer uso requiere conexión para obtener el modelo.
3. Elige un momento, combina fragmentos con Sumar o añade frases desde Texto. También puedes dividir, recortar un hueco o reordenar tramos. El límite total es de tres minutos. Los silencios se estiman por nivel de señal y se distinguen de las pausas sin texto.
4. Para directos largos, desactiva la búsqueda automática, elige los cortes y usa **Transcribir solo el montaje**. Puedes importar subtítulos SRT o VTT. Para exportar tras revisar un enlace usa **Vincular original** con la misma grabación y la misma referencia de tiempo. Los reproductores externos no proporcionan sus fotogramas al editor.
5. En Diseño mueve los encuadres, coloca el título, los subtítulos y hasta nueve imágenes. El reloj del montaje indica dónde aparecerán. Exporta y guarda el resultado antes de cerrar. El MP4 rápido usa H.264, AAC y 30 fps. Si faltan códecs, el navegador puede ofrecer grabación en tiempo real en MP4 o WebM.

## Datos y límites

Las sugerencias combinan reglas por perfil, contexto de las frases, volumen y un diccionario de nombres. Revisa el resultado, especialmente al alternar idiomas. No hay seguimiento automático de rostros, detección visual de cartas ni puntuación de viralidad. Los nombres proceden de la lista pública de [Sleeper](https://api.sleeper.app/v1/players/nfl) y de un glosario complementario. Son referencias ortográficas que incluyen jugadores históricos y prospectos. No indican la plantilla vigente.

La página procesa los archivos localmente. El navegador puede almacenar el modelo en caché y los términos añadidos se guardan en el almacenamiento local. La aplicación no guarda proyectos, videos ni transcripciones en una base de datos. Solo al abrir un enlace se consulta su plataforma. El enlace opcional para continuar en otro dispositivo contiene la identificación del video, perfil, cortes y título en el fragmento de la URL. Quien reciba esa URL puede leer esa información. Las imágenes y correcciones manuales se quedan en la pestaña actual. El navegador puede suspender procesos largos en segundo plano. Mantén la pestaña visible al exportar.

## Desarrollo

Usa Node.js 22.13 o posterior en `studio/`. Ejecuta `npm ci --ignore-scripts`, `npm test` y `npm run dev`. Para verificar la compilación, ejecuta `npm run build` y `npm run preview`. Los dos comandos de servidor escuchan en la interfaz local y proporcionan la lectura de metadatos bajo `/engine/source`. Un alojamiento estático por sí solo permite editar archivos y abrir los reproductores, aunque no proporciona esa ruta. La edición privada alojada tiene una muestra sintética que se omite en esta copia pública. Los recursos de terceros y sus licencias se preparan con `assets.mjs`.

## Motor experimental independiente

La carpeta `motor/` contiene la prueba opcional de FFmpeg y faster-whisper. La interfaz publicada funciona sin este proceso y no le envía archivos. No hace falta configurarlo para usar el editor. Las fuentes remotas dependen de que la plataforma permita leer los medios. Si solo hay audio se puede analizar la voz, pero se necesita el video para renderizar.

Para probar esa carpeta de forma aislada se requieren Python 3.12, FFmpeg con libx264 y libass, DejaVu Sans y un entorno virtual con `pip install -r requirements.txt httpx`. Ejecuta `python -m unittest discover -s tests -v` dentro de `motor/`. Las pruebas producen audio y video sintéticos en un directorio temporal. Fuera de las pruebas el servicio exige el secreto de entorno `CLIP_TOKEN` de al menos 32 caracteres y una sola instancia. Los trabajos usan memoria y espacio temporal hasta cerrarse. La limpieza predeterminada vence tras 35 minutos de inactividad o 6 horas totales. No incluye credenciales, contenidos del canal ni un despliegue automático.

