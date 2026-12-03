import { DEFAULT_SAFETY_STOCK } from "../utils/reorderPoint.js";

export function SupplierField({ providers, value, onChange }) {
  return (
    <label className="fg">
      <span className="flabel">Proveedor habitual</span>
      <select className="inp sel" value={value ?? ""} onChange={e => onChange(e.target.value)}>
        <option value="">Usar la última compra vinculada</option>
        {providers.map(provider => <option key={provider.id} value={provider.id}>{provider.nombre}</option>)}
      </select>
    </label>
  );
}

export function SafetyStockField({ value, onChange }) {
  return (
    <label className="fg">
      <span className="flabel">Stock de seguridad</span>
      <input className="inp" type="number" min="0" step="1" placeholder={String(DEFAULT_SAFETY_STOCK)} value={value ?? ""}
        onChange={e => {
          const { value, validity } = e.target;
          if (validity.valid) onChange(value === "" ? "" : Number(value));
        }} />
    </label>
  );
}
