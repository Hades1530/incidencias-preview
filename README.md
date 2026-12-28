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
