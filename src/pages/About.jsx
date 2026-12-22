import { APP_NAME, APP_VERSION_LABEL, COMPANY, DEVELOPER, DESCRIPTION, copyrightText } from "../brand";

function About({ role }) {
  const capabilities = [
    "Pharmaceutical inventory management",
    "Batch tracking and expiry management",
    "Dispensing and issue stock (FEFO)",
    "Stock adjustments, stocktake and returns",
    "Supplier coordination",
    "Purchase orders",
    "Movement history and audit trail",
    "Role-based workspaces for managers and staff",
    "Reports and analytics",
    "Notifications and alerts",
  ];

  return (
    <div className="px-8 py-8 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold text-gray-900 mb-2">About {APP_NAME}</h1>
      <p className="text-gray-500 text-sm mb-6">{APP_VERSION_LABEL}</p>

      <div className="card space-y-4">
        <p className="text-sm text-gray-700 leading-relaxed">{DESCRIPTION}</p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase">Product</p>
            <p className="text-sm text-gray-900">{APP_NAME}</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase">Company</p>
            <p className="text-sm text-gray-900">{COMPANY}</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase">Developer / Product Owner</p>
            <p className="text-sm text-gray-900">{DEVELOPER}</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase">Version</p>
            <p className="text-sm text-gray-900">{APP_VERSION_LABEL}</p>
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold text-gray-400 uppercase mb-2">Key capabilities</p>
          <ul className="list-disc list-inside text-sm text-gray-700 space-y-1">
            {capabilities.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-gray-400 pt-2">{copyrightText()}</p>
      </div>
    </div>
  );
}

export default About;
