import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import {
  Utensils,
  Mail,
  Lock,
  Eye,
  EyeOff,
  MapPin,
  Bike,
  Bot,
  ArrowRight,
  LoaderCircle,
  AlertCircle,
} from "lucide-react";

import { useAuth } from "../context/AuthContext";

export default function Login() {
  const navigate = useNavigate();
  const { login, loading } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    try {
      const user = await login(email, password);

      const dashboards = {
        CUSTOMER: "/customer",
        RESTAURANT: "/restaurant",
        RIDER: "/rider",
      };

      navigate(dashboards[user.role] || "/", {
        replace: true,
      });
    } catch (err) {
      setError(
        err.response?.data?.error?.message ||
        "Unable to sign in. Please try again."
      );
    }
  }

  const features = [
    {
      icon: MapPin,
      title: "Real-time tracking",
      description: "Know where your order is, every second.",
    },
    {
      icon: Bike,
      title: "Intelligent dispatch",
      description: "Smart matching for faster deliveries.",
    },
    {
      icon: Bot,
      title: "AI-powered support",
      description: "Get instant answers about your order.",
    },
  ];

  return (
    <div className="min-h-screen grid lg:grid-cols-2">

      {/* Brand section */}
      <section className="hidden lg:flex flex-col justify-between bg-gradient-to-br from-red-600 via-red-700 to-red-950 text-white p-12 xl:p-20 relative overflow-hidden">

        <div className="absolute w-96 h-96 rounded-full bg-white/5 -top-32 -right-32" />

        <div className="absolute w-80 h-80 rounded-full bg-white/5 -bottom-32 -left-32" />

        <div className="relative flex items-center gap-3">
          <div className="bg-white/20 p-3 rounded-2xl">
            <Utensils size={28} />
          </div>

          <span className="text-2xl font-bold">
            Tomato Live
          </span>
        </div>

        <div className="relative">
          <p className="text-red-200 font-semibold tracking-widest text-sm uppercase mb-5">
            The smarter way to deliver
          </p>

          <h1 className="text-5xl xl:text-6xl font-bold leading-tight">
            Good food.
            <br />
            Smart delivery.
          </h1>

          <p className="mt-6 text-red-100 text-lg max-w-md">
            From the kitchen to your doorstep,
            stay connected at every step.
          </p>

          <div className="mt-12 space-y-6">
            {features.map((feature) => {
              const Icon = feature.icon;

              return (
                <div
                  key={feature.title}
                  className="flex items-center gap-4"
                >
                  <div className="bg-white/15 rounded-xl p-3">
                    <Icon size={24} />
                  </div>

                  <div>
                    <h3 className="font-semibold">
                      {feature.title}
                    </h3>

                    <p className="text-sm text-red-200">
                      {feature.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <p className="relative text-red-200 text-sm">
          Tomato Live — Smart Delivery Platform
        </p>
      </section>

      {/* Login section */}
      <section className="flex items-center justify-center bg-white px-6 py-12">

        <div className="w-full max-w-md">

          <div className="flex items-center gap-2 text-red-600 mb-10 lg:hidden">
            <Utensils size={28} />
            <span className="text-2xl font-bold">
              Tomato Live
            </span>
          </div>

          <h2 className="text-4xl font-bold text-gray-900">
            Welcome back!
          </h2>

          <p className="mt-3 text-gray-500">
            Sign in to your Tomato Live account.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-6 flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700"
            >
              <AlertCircle size={18} />
              {error}
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="mt-8 space-y-6"
          >

            <div>
              <label
                htmlFor="email"
                className="block text-sm font-semibold text-gray-700 mb-2"
              >
                Email address
              </label>

              <div className="relative">
                <Mail
                  size={20}
                  className="absolute left-4 top-3.5 text-gray-400"
                />

                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                  className="w-full rounded-xl border border-gray-300 py-3 pl-12 pr-4 outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-sm font-semibold text-gray-700 mb-2"
              >
                Password
              </label>

              <div className="relative">
                <Lock
                  size={20}
                  className="absolute left-4 top-3.5 text-gray-400"
                />

                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                  className="w-full rounded-xl border border-gray-300 py-3 pl-12 pr-12 outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500"
                />

                <button
                  type="button"
                  aria-label={
                    showPassword
                      ? "Hide password"
                      : "Show password"
                  }
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-3.5 text-gray-400 hover:text-gray-700"
                >
                  {showPassword
                    ? <EyeOff size={20} />
                    : <Eye size={20} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-semibold py-3.5 transition-colors"
            >
              {loading ? (
                <>
                  <LoaderCircle
                    size={20}
                    className="animate-spin"
                  />
                  Signing in...
                </>
              ) : (
                <>
                  Sign in
                  <ArrowRight size={20} />
                </>
              )}
            </button>

          </form>

          <p className="mt-6 text-center text-sm text-gray-600">
            Don&apos;t have an account?{" "}
            <Link
              to="/signup"
              className="font-semibold text-red-600 hover:text-red-700"
            >
              Sign up
            </Link>
          </p>

          <div className="mt-10 border-t border-gray-200 pt-6 text-center">

            <p className="text-sm text-gray-500">
              One platform. Three experiences.
            </p>

            <div className="flex justify-center flex-wrap gap-2 mt-4">
              {["Customer", "Restaurant", "Rider"].map(
                (role) => (
                  <span
                    key={role}
                    className="rounded-full bg-gray-100 text-gray-600 px-4 py-2 text-xs font-medium"
                  >
                    {role}
                  </span>
                )
              )}
            </div>

          </div>

        </div>
      </section>
    </div>
  );
}