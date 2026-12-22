import { useState } from "react";
import { supabase } from "../services/supabase";
import { Pill, Eye, EyeOff, Lock, Mail, LogIn, UserPlus } from "lucide-react";

function Login({ onLogin }) {
  const [role, setRole] = useState("manager");
  const [mode, setMode] = useState("login"); // 'login' | 'signup' (staff only)
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fullName, setFullName] = useState("");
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
      const { data, error: authError } =
        await supabase.auth.signInWithPassword({
          email,
          password,
        });

      if (authError) throw authError;

      const { data: profile, error: profileError } =
        await supabase
          .from("profiles")
          .select("full_name, role")
          .eq("id", data.user.id)
          .single();

      if (profileError || !profile) {
        // Authentication succeeded. A profile-read/missing failure must not
        // block login or sign the user out — proceed with a fallback profile
        // and surface a warning. The app's auth listener reloads the real one.
        setError(
          profileError
            ? "Signed in, but we could not load your profile. You may need to contact your administrator."
            : "No pharmacy profile found for this account. Signed in with a temporary staff profile."
        );
        onLogin({
          user: data.user,
          profile: {
            id: data.user.id,
            full_name:
              data.user.user_metadata?.full_name ||
              data.user.email ||
              "User",
            role: "staff",
          },
        });
        return;
      }

      if (!["manager", "staff"].includes(profile.role)) {
        setError("Your account has no valid pharmacy role assigned.");
        setLoading(false);
        return;
      }

      if (profile.role !== role) {
        const selectedLabel = role === "manager" ? "Manager" : "Staff";
        throw new Error(
          `This account is registered as a ${profile.role}, not a ${selectedLabel}. Please select the correct role.`
        );
      }

      onLogin({
        user: data.user,
        profile,
      });
    } catch (err) {
      await supabase.auth.signOut();
      setError(err.message || "Unable to sign in.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSignup(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccess("");

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      setLoading(false);
      return;
    }

    try {
      const { data, error: authError } = await supabase.auth.signUp({
        email,
        password,
      });

      if (authError) throw authError;

      if (!data?.user) {
        throw new Error("Unable to create account.");
      }

      const { error: profileError } = await supabase
        .from("profiles")
        .insert({
          id: data.user.id,
          full_name: fullName.trim(),
          role: "staff",
        });

      if (profileError) throw profileError;

      setSuccess(
        "Account created successfully! Please check your email to confirm your account, then sign in."
      );
      setMode("login");
      setEmail("");
      setPassword("");
      setConfirmPassword("");
      setFullName("");
    } catch (err) {
      setError(err.message || "Unable to create account.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">

      <div className="w-full max-w-md">

        <div className="mb-8 text-center">
          <div className="w-16 h-16 mx-auto mb-4 bg-[#0ea5a0] rounded-2xl flex items-center justify-center">
            <Pill size={32} className="text-white" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">PharmaTrack</h1>
          <p className="text-gray-500 text-sm">Pharmacy Supply Chain Management</p>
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
                  setMode("login");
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
                  setMode("login");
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
              : "Sign in or create a staff account."}
          </p>

          {role === "staff" && mode === "signup" ? (
            <form onSubmit={handleSignup} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Full Name
                </label>
                <input
                  type="text"
                  placeholder="Enter your full name"
                  className="input-field"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>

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

              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Password
                </label>
                <div className="relative">
                  <Lock size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type={showPassword ? "text" : "password"}
                    placeholder="Create a password"
                    className="input-field pl-10 pr-10"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength="6"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type={showPassword ? "text" : "password"}
                    placeholder="Confirm your password"
                    className="input-field pl-10 pr-10"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </div>
              </div>

              {error && (
                <div className="alert-error text-sm">{error}</div>
              )}
              {success && (
                <div className="alert-success text-sm">{success}</div>
              )}

              <button
                type="submit"
                className="btn-primary w-full"
                disabled={loading}
              >
                {loading ? <UserPlus size={18} className="mr-2 animate-spin" /> : <UserPlus size={18} className="mr-2" />}
                {loading ? "Creating account..." : "Create Staff Account"}
              </button>

              <button
                type="button"
                className="btn-ghost w-full text-sm text-[#0ea5a0] hover:text-[#0d7c78]"
                onClick={() => {
                  setMode("login");
                  setError("");
                  setSuccess("");
                }}
              >
                Already have an account? Sign in
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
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

              {error && (
                <div className="alert-error text-sm">{error}</div>
              )}

              <button
                type="submit"
                className="btn-primary w-full"
                disabled={loading}
              >
                {loading ? <LogIn size={18} className="mr-2 animate-spin" /> : <LogIn size={18} className="mr-2" />}
                {loading ? "Signing in..." : "Sign In"}
              </button>

              {role === "staff" && (
                <div className="mt-3">
                  <button
                    type="button"
                    className="w-full btn-ghost text-sm text-[#0ea5a0] hover:text-[#0d7c78]"
                    onClick={() => {
                      setMode("signup");
                      setError("");
                      setSuccess("");
                    }}
                  >
                    <UserPlus size={16} className="mr-2" />
                    Don't have an account? Create staff account
                  </button>
                </div>
              )}
            </form>
          )}

          {role === "manager" && (
            <div className="mt-6 pt-6 border-t border-gray-100 text-center">
              <p className="text-xs text-gray-400">
                No self-registration. Manager accounts are created by your system administrator.
              </p>
            </div>
          )}
        </div>

      </div>

    </div>
  );
}

export default Login;
