# FENIX FIGHT 3D — versión web

## Cómo ejecutarlo

**No abras `index.html` con doble clic** (`file://`): Chrome, Firefox y otros navegadores restringen los módulos ES y recursos locales por seguridad. Inicia un servidor HTTP dentro de esta carpeta:

- **Windows:** doble clic en `iniciar-windows.bat`.
- **macOS:** doble clic en `iniciar-mac.command`.
- **Linux / cualquier sistema con Python 3:** ejecuta `./iniciar-local.sh` o `python3 iniciar-local.py`.

El lanzador abre el navegador predeterminado en <http://127.0.0.1:8000/> y mantiene abierta la ventana del servidor. Cuando termines, pulsa Ctrl+C o cierra esa ventana. Solo requiere Python 3; no requiere `npm`, paquetes externos ni CDN.

Para publicarlo en GitHub Pages, sube directamente el contenido de esta carpeta: `index.html` queda en la raíz.

## Compatibilidad

El juego usa ES Modules, WebGL 2 y archivos locales. Se verificó el arranque y una partida en Chromium 156 y Firefox 159. En Edge moderno se espera compatibilidad por su motor Chromium; no se probó de forma independiente. No se dispuso de Safari para validar esta entrega. Mantén el navegador actualizado y habilita WebGL.

## Controles por defecto

- **Jugador 1:** WASD para moverse; J golpe; K fuerte; L especial; I saltar; U defender; O dash; P esquivar; H definitivo; Enter pausa.
- **Jugador 2:** flechas para moverse; N golpe; M fuerte; B especial; K saltar; L defender; J dash; V esquivar; G definitivo; T pausa.
- También admite dos mandos mediante Gamepad API. Los controles pueden reasignarse desde pausa.

La primera interacción del usuario habilita el audio del navegador. Para activar/desactivar el monitor de rendimiento, presiona F3.

## Arte de combate

19 luchadores usan los recortes transparentes del arte aportado, animados con transiciones suaves sobre planos de frente a la cámara de combate. El yaw lógico continúa apuntando al rival. Como las imágenes de origen son láminas de referencia y no secuencias de cuadros, los movimientos se realizan por transformaciones del sprite y conservan la lógica 3D de combate, hitboxes y efectos. MANIN y BENJA mantienen el modelo procedural porque no venían en el ZIP; el roster de 21 se conserva.
