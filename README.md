# Incidencias · Entregas y Ventas

Vista previa **estática para GitHub Pages**. Es una demostración de interfaz con datos simulados, sin backend, frameworks, CDNs ni paso de compilación. No procesa información real ni proporciona seguridad de producción.

## Ver localmente

Desde la raíz del proyecto:

```bash
python3 -m http.server 8080
```

Abre `http://localhost:8080`. Para abrir mediante GitHub Pages, publica el contenido de esta carpeta con Pages configurado en la rama y directorio correspondientes; `index.html` es el punto de entrada.

## Accesos de demostración

| Rol | Correo | Contraseña |
| --- | --- | --- |
| Administrador | `admin1@empresa.com` | `Admin#2026` |
| Administrador | `admin2@empresa.com` | `Admin#2027` |
| Conductor/Vendedor | `vendedor01@empresa.com` a `vendedor10@empresa.com` | `Venta#2026-01` a `Venta#2026-10` |

## Datos y sesión

La aplicación guarda usuarios, incidencias y la sesión activa únicamente en **localStorage de este navegador**, bajo `inc_usuarios`, `inc_incidencias` e `inc_sesion_actual`. La sesión se conserva al recargar; se cierra automáticamente tras 15 minutos sin interacción. El contador está visible en la cabecera.

Se incluyen 14 reportes de ejemplo. Las fotos de demostración corresponden a una factura ficticia. Los nuevos archivos se guardan como dataURL y limitados a 5 MB. Un navegador puede rechazar almacenamientos grandes; borrar datos del sitio restablece la demostración inicial.

El panel administrador permite filtrar, paginar, actualizar prioridades/estados, administrar usuarios y descargar un archivo `.xlsx` real de los resultados filtrados. El Excel contiene el nombre de la foto y no incrusta la imagen. Las contraseñas y las sesiones son simuladas y no deben utilizarse con información real.

La hoja `assets/css/app.css` es la misma de la aplicación de producción, sin modificaciones. Esta carpeta incluye `robots.txt` de bloqueo y metadatos de no indexación para evitar que la vista previa sea descubierta en buscadores.

## Activar GitHub Pages (una sola vez)

1. Entra al repositorio en GitHub → **Settings → Pages**.
2. En *Source* elige **GitHub Actions** y guarda.
3. Ve a la pestaña **Actions**, abre el workflow *Publicar vista previa* (si falló antes de activar Pages, pulsa **Re-run jobs**) → **Run workflow**.
4. La URL queda publicada en *Settings → Pages*, con el formato `https://hades1530.github.io/incidencias-preview/`.

> **Nota:** en repositorios **privados**, GitHub Pages requiere plan **GitHub Pro/Team/Enterprise**. Si tu cuenta es gratuita, cambia la visibilidad de *este* repositorio (solo la vista previa, con datos simulados) a **público** en *Settings → General → Change visibility*. El código real y la base de datos están en el repositorio privado `incidencias-app`.

## Editar desde cualquier lugar

Pulsa `.` en el repositorio en GitHub (o usa `github.dev/incidencias-preview`) para editarlo en línea. Cada commit a `main` republica la página automáticamente.
