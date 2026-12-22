import { useEffect, useState } from "react";
import { supabase } from "../services/supabase";
import { Truck } from "lucide-react";

function Suppliers({ role }) {
  const isManager = role === "manager";
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    contact_person: "",
    phone: "",
    email: "",
    address: "",
    products_supplied: ""
  });

  useEffect(() => {
    fetchSuppliers();
  }, []);

  async function fetchSuppliers() {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from("suppliers")
        .select("*")
        .order("name");

      if (error) throw error;
      setSuppliers(data || []);
    } catch (err) {
      setError(err.message || "Could not load suppliers.");
    } finally {
      setLoading(false);
    }
  }

  async function handleAddSupplier(e) {
    e.preventDefault();
    if (!isManager) return;
    setError("");
    setSuccess("");
    setLoading(true);

    try {
      const { error } = await supabase
        .from("suppliers")
        .insert([{
          name: formData.name.trim(),
          contact_person: formData.contact_person.trim() || null,
          phone: formData.phone.trim() || null,
          email: formData.email.trim() || null,
          address: formData.address.trim() || null,
          products_supplied: formData.products_supplied.split(",").map(s => s.trim()).filter(Boolean)
        }]);

      if (error) throw error;

      setFormData({
        name: "", contact_person: "", phone: "", email: "", address: "", products_supplied: ""
      });
      setShowForm(false);
      setSuccess("Supplier added successfully.");
      await fetchSuppliers();
    } catch (err) {
      setError(err.message || "Could not add supplier.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="px-8 py-8 max-w-7xl mx-auto space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Suppliers</h1>
          <p className="text-gray-500 text-sm">Manage your pharmaceutical suppliers.</p>
        </div>
        {isManager && (
          <button
            type="button"
            className="btn-primary"
            onClick={() => setShowForm(!showForm)}
          >
            <Truck size={16} className="mr-2" />
            Add Supplier
          </button>
        )}
      </div>

      {error && <div className="alert-error text-sm">{error}</div>}
      {success && <div className="alert-success text-sm">{success}</div>}

      {isManager && showForm && (
        <div className="card">
          <form onSubmit={handleAddSupplier} className="space-y-4">
            <h2 className="text-lg font-bold text-gray-900 mb-2">Add New Supplier</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Supplier Name
                </label>
                <input
                  placeholder="Supplier name"
                  required
                  className="input-field"
                  value={formData.name}
                  onChange={e => setFormData({ ...formData, name: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Contact Person
                </label>
                <input
                  placeholder="Contact person"
                  className="input-field"
                  value={formData.contact_person}
                  onChange={e => setFormData({ ...formData, contact_person: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Phone
                </label>
                <input
                  type="tel"
                  placeholder="Phone number"
                  className="input-field"
                  value={formData.phone}
                  onChange={e => setFormData({ ...formData, phone: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Email
                </label>
                <input
                  type="email"
                  placeholder="Email address"
                  className="input-field"
                  value={formData.email}
                  onChange={e => setFormData({ ...formData, email: e.target.value })}
                />
              </div>
              <div className="col-span-full">
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Address
                </label>
                <input
                  placeholder="Street, city, postal code"
                  className="input-field"
                  value={formData.address}
                  onChange={e => setFormData({ ...formData, address: e.target.value })}
                />
              </div>
              <div className="col-span-full">
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Products Supplied
                </label>
                <input
                  placeholder="e.g. Amoxicillin, Paracetamol, Ibuprofen"
                  className="input-field"
                  value={formData.products_supplied}
                  onChange={e => setFormData({ ...formData, products_supplied: e.target.value })}
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-4">
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setShowForm(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? "Saving..." : "Save Supplier"}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="card">
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Supplier</th>
                <th>Contact Person</th>
                <th>Phone</th>
                <th>Email</th>
                <th>Address</th>
                <th>Products Supplied</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="6" className="text-center py-8 text-gray-400">Loading suppliers...</td></tr>
              ) : suppliers.length === 0 ? (
                <tr><td colSpan="6" className="text-center py-8 text-gray-400">No suppliers added yet.</td></tr>
              ) : (
                suppliers.map(supplier => (
                  <tr key={supplier.id}>
                    <td>{supplier.name}</td>
                    <td>{supplier.contact_person || "-"}</td>
                    <td>{supplier.phone || "-"}</td>
                    <td>{supplier.email || "-"}</td>
                    <td>{supplier.address || "-"}</td>
                    <td>{(supplier.products_supplied || []).join(", ") || "-"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default Suppliers;
