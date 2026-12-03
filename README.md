# Mundo Muebles Popayán — ERP v10.0

**Moda en el Hogar · Popayán, Cauca**

## Instalación y uso

```bash
npm ci
npm run dev -- --host 127.0.0.1
```

## Cuentas iniciales

| Correo | Rol |
| --- | --- |
| gerencia@mundomuebles.com | Administrador |
| vendedor@mundomuebles.com | Vendedor |
| bodega@mundomuebles.com | Bodeguero |

En una instalación nueva, usa las claves iniciales definidas en `src/data/initialData.js` y cámbialas desde **Usuarios**. Una instalación con usuarios guardados usa las credenciales que tenga registradas.

## Permisos por rol

| Función                          | Admin | Vendedor | Bodeguero |
|----------------------------------|-------|----------|-----------|
| Dashboard                        | ✅    | ✅       | ✅        |
| Punto de Venta (POS)             | ✅    | ✅       | ❌        |
| Historial de Ventas              | ✅    | ✅       | ❌        |
| Lista de Productos               | ✅    | ✅       | ✅        |
| Registrar / Editar Productos     | ✅    | ❌       | ✅        |
| Eliminar Productos               | ✅    | ❌       | ❌        |
| Kardex / Ajuste de Stock         | ✅    | ❌       | ✅        |
| Proveedores                      | ✅    | ❌       | ✅        |
| Compras (editar / eliminar)      | ✅    | ❌       | ✅        |
| Clientes                         | ✅    | ✅       | ❌        |
| Reportes con rango de fechas     | ✅    | ❌       | ❌        |
| Usuarios                         | ✅    | ❌       | ❌        |
| Exportar / Respaldo              | ✅    | ❌       | ❌        |

## Mejoras incluidas en v4.0

1. **Paleta azul** — identidad de marca Mundo Muebles aplicada en toda la interfaz
2. **Roles funcionales** — Administrador, Vendedor y Bodeguero con rutas y acciones protegidas
3. **Sin Google OAuth** — autenticación 100% local basada en usuarios del sistema
4. **Dinero recibido y cambio** — calculado automáticamente en el POS y aparece en la factura PDF
5. **Cédula del cliente en factura** — el número de documento viaja al PDF para garantías
6. **Historial de Ventas** (`/ventas`) — búsqueda por cliente, fecha y producto + reimpresión de recibo
7. **Compras editables** — editar y eliminar compras con reversión automática de stock y kardex
8. **Reportes con rango de fechas** — filtros por período (Hoy, 7d, 30d, 3m, rango personalizado)
9. **Respaldo completo** — exporta/importa todo el sistema a JSON desde Exportar
10. **Archivos duplicados eliminados** — estructura limpia sin Login.jsx, OtherPages.jsx, Products.jsx

## Respaldo de datos

⚠️ Los datos se guardan en `localStorage`. Para no perderlos:
- Ve a **Exportar > Respaldo completo** y descarga el `.json` regularmente
- Al cambiar de equipo, restaura con el mismo botón

## Próximos pasos sugeridos

- Migrar a base de datos (Supabase, Firebase, o API propia)
- Módulo de garantías vinculado a ventas
- Notificaciones de stock bajo por WhatsApp
## Análisis del chatbot y punto de reorden

Entra como Administrador y abre **PQRSF** en el menú. Registra solicitudes, consulta el Pareto de todos los casos o de los pendientes y marca como solucionados los casos atendidos. **Actualizar análisis** envía al agente únicamente los casos abiertos o pendientes. Los hallazgos se muestran con evidencia y una acción por problema.

Para conectar el agente, guarda la URL autorizada en `PQRSF_CHATBOT_WEBHOOK_URL` dentro de `.env.local` y reinicia Vite. El proxy mantiene la URL en el servidor. Si falta o el agente no responde, la tarjeta usa reglas temáticas locales y las solicitudes permanecen en el navegador. Para revisar la compilación local, ejecuta `npm run build` y luego `npm run preview -- --host 127.0.0.1`. El proxy funciona tanto en desarrollo como en la vista previa local de Vite.

### Contrato de la API con n8n

1. Abre el workflow asociado al webhook actual. Si comienza con **Webhook**, verifica que el nodo del modelo reciba el prompt completo desde `{{ $json.body.chatInput }}` o `{{ $json.body.input }}`. Si un nodo intermedio ya extrajo el cuerpo, usa el campo equivalente de ese nodo.
2. Si el workflow tiene instrucciones fijas o un **Structured Output Parser** que solo admite la respuesta anterior, conserva sus campos y añade `qualitative` como arreglo. Cada elemento exige `title`, `diagnosis`, `action` y `case_ids`. Los ID deben ser los mismos que entraron en la solicitud. Devuelve `[]` cuando los mensajes no permitan sustentar ningún hallazgo. [Structured Output Parser de n8n](https://docs.n8n.io/integrations/builtin/cluster-nodes/sub-nodes/n8n-nodes-langchain.outputparserstructured/)
3. Verifica que la respuesta del webhook incluya el resultado completo. Si usas **Respond to Webhook**, conserva `qualitative` en el cuerpo JSON. El ERP también acepta el resultado envuelto en `output`. Prueba desde **PQRSF → Actualizar análisis** con casos ficticios y comprueba que la tarjeta muestre el hallazgo, sus casos y la acción. [Respond to Webhook de n8n](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.respondtowebhook/)

Ejemplo de respuesta, con un ID ficticio que debe coincidir con el caso enviado durante la prueba.

```json
{
  "classifications": [
    {
      "id": "PQ-101",
      "type": "Q",
      "category": "Logística y Entregas",
      "urgency": "Alta"
    }
  ],
  "qualitative": [
    {
      "title": "Pedido sin entrega tras la fecha prometida",
      "diagnosis": "El cliente reporta cinco días de retraso. Revisar la guía para establecer si la demora ocurrió antes o después del despacho.",
      "action": "Logística debe verificar hoy la fecha prometida y el último movimiento de la guía, informar al cliente y revisar el caso al día siguiente si continúa sin entrega.",
      "case_ids": ["PQ-101"]
    }
  ]
}
```

El punto de reorden se actualiza desde ventas, Kardex, existencias y compras del ERP. La demanda es el total de salidas registradas en 30 días dividido entre 30. El plazo medio se obtiene de las recepciones con fecha de pedido y recepción del proveedor habitual o de la última compra vinculada. Si todavía no hay mediciones, el administrador o responsable de bodega puede registrar el plazo en **Proveedores**. El stock de seguridad se configura por variante y usa 3 unidades por defecto.

El punto de reorden se redondea hacia arriba. La cantidad sugerida procura cubrir el punto de reorden y otro plazo de demanda, propone al menos una unidad al llegar al umbral y descuenta las unidades de órdenes pendientes. **Generar orden de compra** abre una orden pendiente con los datos de la variante. Al guardar la recepción, el ERP incorpora las unidades al inventario.

