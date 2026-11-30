# Gastos

Aplicación web de gestión de gastos personales. Proyecto de práctica hecho con HTML, CSS y JavaScript vanilla: sin dependencias, sin servidor y funciona offline.

## Para qué existe este repositorio

Es un campo de pruebas para aprender a programar con IA sin miedo. La app es pequeña y fácil de entender a propósito: cada nueva funcionalidad es una excusa para practicar un flujo de trabajo con IA. Por ejemplo, planificar antes de programar, escribir los tests primero, depurar un error o revisar un cambio antes de integrarlo. Lo importante no es la funcionalidad, sino aprender a guiar a la IA, revisar lo que hace y decidir cuándo aceptar o corregir. Las reglas que la IA debe respetar están en [AGENTS.md](AGENTS.md).

## Cómo abrir la app

1. Descarga o clona el repositorio.
2. Haz doble clic en `index.html`. Se abre en tu navegador con el protocolo `file://`; no hace falta instalar nada.

Para probarla rápido, pulsa **Cargar datos de ejemplo**: se crean 15 gastos repartidos entre el mes actual y los dos anteriores.

Los datos se guardan en el `localStorage` del navegador, en la clave `gastos.v1`. Son locales a ese navegador y a esa ruta del archivo.

## Funcionalidad

- Añadir, editar y eliminar gastos (importe, fecha, categoría y descripción opcional). Eliminar pide confirmación.
- Categorías: Alimentación, Transporte, Hogar, Ocio, Salud y Otros.
- Listado ordenado por fecha, de más reciente a más antigua.
- Filtros por mes y por categoría.
- Resumen con el total del mes seleccionado y el total por categoría.
- Validación del formulario con mensajes por campo.
- Diseño responsive, navegable con teclado y con modo oscuro automático.

## Ideas para practicar

- Añadir la funcionalidad de exportar los gastos en formato CSV.
- Evaluar si debemos permitir que el usuario pueda registrar gastos en fechas futuras.
- Añadir gráficos por categoría usando canvas, SVG o alguna idea similar.
- Añadir la funcionalidad de crear gastos recurrentes.
- Implementar un flujo de CI que impida mergear en la rama principal si los tests no pasan en verde.
- Migrar a módulos ES con Vite y Node.
- Presupuesto mensual por categoría con aviso al acercarse o pasarse del límite.
- Comparar con el mes anterior: la variación en euros y en porcentaje del total y de cada categoría.

## Cómo ejecutar los tests

Haz doble clic en `tests/tests.html`. Los tests se ejecutan al cargar la página y muestran:

- un resumen en verde (todo bien) o en rojo (hay fallos),
- el resultado de cada test agrupado por bloque, con el error de los que fallan.

El título de la pestaña también indica el resultado (por ejemplo, `✔ 80/80 · Tests Gastos`), y los fallos se escriben en la consola del navegador.

## Estructura

```
index.html            Página de la app
css/styles.css        Estilos
js/expenses.js        Lógica de dominio pura (validar, filtrar, totales, formato)
js/storage.js         Lectura y escritura en localStorage
js/ui.js              Render y eventos del DOM
js/app.js             Arranque y conexión entre capas
tests/tests.html      Página que ejecuta los tests
tests/runner.js       Mini runner de tests propio (MiniTest)
tests/*.test.js       Tests
AGENTS.md             Convenciones para quien trabaje en el proyecto (personas o IA)
```

Las convenciones técnicas (por qué no hay módulos ES, importes en céntimos, separación dominio/UI…) están en [AGENTS.md](AGENTS.md).

## Licencia

[MIT](LICENSE).
