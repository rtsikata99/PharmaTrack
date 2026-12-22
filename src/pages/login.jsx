import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../services/supabase";
import { Pill, Eye, EyeOff, Lock, Mail, LogIn } from "lucide-react";
import { APP_NAME, SHORT_DESCRIPTION } from "../brand";

function Login({ onLogin }) {
  const navigate = useNavigate();
  const [role, setRole] = useState("manager");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleLogin(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccess("");

    try {
      const loginEmail =
        role === "staff"
          ? username.includes("@")
            ? username.trim()
            : `${username.trim().toLowerCase()}@staff.pharmatrack.local`
          : email.trim();

      const { data, error: authError } =
        await supabase.auth.signInWithPassword({
          email: loginEmail,
          password,
        });

      if (authError) throw authError;

      let profile = null;
      const withAvatar = await supabase
        .from("profiles")
        .select("id, full_name, role, avatar_url, is_active")
        .eq("id", data.user.id)
        .single();

      if (!withAvatar.error && withAvatar.data) {
        profile = withAvatar.data;
      } else {
        const minimal = await supabase
          .from("profiles")
          .select("id, full_name, role, is_active")
          .eq("id", data.user.id)
          .single();
        if (!minimal.error && minimal.data) {
          profile = minimal.data;
        }
      }

      if (!profile) {
        await supabase.auth.signOut();
        setError(
          "No pharmacy profile found for this account. Contact your administrator."
        );
        setLoading(false);
        return;
      }

      if (!["manager", "staff"].includes(profile.role)) {
        setError("Your account has no valid pharmacy role assigned.");
        setLoading(false);
        return;
      }

      if (profile.is_active === false) {
        await supabase.auth.signOut();
        setError("Your account has been deactivated. Contact your administrator.");
        setLoading(false);
        return;
      }

      if (profile.role !== role) {
        if (role === "manager") {
          throw new Error(
            "Your account does not have Manager access. Please select Staff Login."
          );
        }
        throw new Error(
          "Your account does not have Staff access. Please select Manager Login."
        );
      }

      await onLogin({
        user: data.user,
        profile,
      });
      navigate("/", { replace: false });
    } catch (err) {
      await supabase.auth.signOut();
      setError(err.message || "Unable to sign in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 px-4 py-8 gap-6">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="w-16 h-16 mx-auto mb-4 bg-[#0ea5a0] rounded-2xl flex items-center justify-center">
            <Pill size={32} className="text-white" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">{APP_NAME}</h1>
          <p className="text-gray-500 text-sm">{SHORT_DESCRIPTION}</p>
        </div>

        <div className="card">
          <div className="mb-6 flex items-center justify-between">
            <h2 className="text-xl font-bold text-gray-900">
              {role === "manager" ? "Manager Login" : "Staff Login"}
            </h2>
            <div className="flex gap-1 rounded-lg border border-[#e2e8f0] bg-white p-0.5">
              <button
                onClick={() => {
                  setRole("manager");
                  setError("");
                  setSuccess("");
                }}
                className={`px-4 py-2 text-xs font-medium rounded-md transition-all ${
                  role === "manager"
                    ? "bg-[#0ea5a0] text-white shadow-sm"
                    : "text-gray-600 hover:bg-gray-50"
                }`}
              >
                Manager
              </button>
              <button
                onClick={() => {
                  setRole("staff");
                  setError("");
                  setSuccess("");
                }}
                className={`px-4 py-2 text-xs font-medium rounded-md transition-all ${
                  role === "staff"
                    ? "bg-[#0ea5a0] text-white shadow-sm"
                    : "text-gray-600 hover:bg-gray-50"
                }`}
              >
                Staff
              </button>
            </div>
          </div>

          <p className="text-sm text-gray-500 mb-4">
            {role === "manager"
              ? "Authorised pharmacy personnel only."
              : "Sign in with your staff account."}
          </p>

          <form onSubmit={handleLogin} className="space-y-4">
            {role === "staff" ? (
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Username
                </label>
                <div className="relative">
                  <Mail size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Enter your username"
                    className="input-field pl-10"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Email Address
                </label>
                <div className="relative">
                  <Mail size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="email"
                    placeholder="Enter your email"
                    className="input-field pl-10"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                Password
              </label>
              <div className="relative">
                <Lock size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your password"
                  className="input-field pl-10 pr-10"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {error && <div className="alert-error text-sm">{error}</div>}
            {success && <div className="alert-success text-sm">{success}</div>}

            <button
              type="submit"
              className="btn-primary w-full"
              disabled={loading}
            >
              {loading ? <LogIn size={18} className="mr-2 animate-spin" /> : <LogIn size={18} className="mr-2" />}
              {loading ? "Signing in..." : "Sign In"}
            </button>
          </form>

          {role === "manager" && (
            <div className="mt-6 pt-6 border-t border-gray-100 text-center">
              <p className="text-xs text-gray-400">
                No self-registration. Manager accounts are created by your system administrator.
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="text-center space-y-1">
        <p className="text-xs text-gray-400">
          © {new Date().getFullYear()} Tsikata Raphael. All Rights Reserved.
        </p>
        <p className="text-xs text-gray-400">A Tsikata Raphael Company.</p>
      </div>
    </div>
  );
}

export default Login;
