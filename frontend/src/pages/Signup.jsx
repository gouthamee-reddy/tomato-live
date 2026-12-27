import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Bike,
  Bot,
  CheckCircle,
  Eye,
  EyeOff,
  LoaderCircle,
  Lock,
  Mail,
  MapPin,
  Store,
  UserRound,
  Utensils,
} from "lucide-react";

import RestaurantLocationPicker from "../components/RestaurantLocationPicker";
import { useAuth } from "../context/AuthContext";

const roles = [
  {
    id: "CUSTOMER",
    label: "Customer",
    description: "Order food and follow every delivery.",
    icon: UserRound,
  },
  {
    id: "RESTAURANT",
    label: "Restaurant Partner",
    description: "Manage your restaurant's incoming orders.",
    icon: Store,
  },
  {
    id: "RIDER",
    label: "Delivery Partner",
    description: "Accept deliveries when you choose to go online.",
    icon: Bike,
  },
];

const dashboards = {
  CUSTOMER: "/customer",
  RESTAURANT: "/restaurant",
  RIDER: "/rider",
};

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

const initialFields = {
  name: "",
  email: "",
  phone: "",
  password: "",
  confirmPassword: "",
  restaurantName: "",
  address: "",
  latitude: null,
  longitude: null,
  cuisineType: "",
  vehicleType: "MOTORCYCLE",
  vehicleRegistration: "",
  operatingArea: "",
};

function TextField({
  id,
  label,
  icon: Icon,
  type = "text",
  value,
  onChange,
  placeholder,
  autoComplete,
  required = true,
  disabled,
  maxLength,
  inputMode,
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-2 block text-sm font-semibold text-gray-700"
      >
        {label}
      </label>
      <div className="relative">
        <Icon
          size={19}
          className="absolute left-4 top-3.5 text-gray-400"
        />
        <input
          id={id}
          type={type}
          value={value}
          onChange={event => onChange(event.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required={required}
          disabled={disabled}
          maxLength={maxLength}
          inputMode={inputMode}
          className="w-full rounded-xl border border-gray-300 py-3 pl-12 pr-4 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500 disabled:bg-gray-50"
        />
      </div>
    </div>
  );
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  visible,
  onToggle,
  disabled,
  confirm = false,
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-2 block text-sm font-semibold text-gray-700"
      >
        {label}
      </label>
      <div className="relative">
        <Lock
          size={19}
          className="absolute left-4 top-3.5 text-gray-400"
        />
        <input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={event => onChange(event.target.value)}
          placeholder={confirm ? "Re-enter your password" : "At least 8 characters"}
          autoComplete="new-password"
          minLength={confirm ? undefined : 8}
          required
          disabled={disabled}
          className="w-full rounded-xl border border-gray-300 py-3 pl-12 pr-12 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500 disabled:bg-gray-50"
        />
        <button
          type="button"
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={visible}
          onClick={onToggle}
          disabled={disabled}
          className="absolute right-4 top-3.5 text-gray-400 hover:text-gray-700 disabled:opacity-50"
        >
          {visible ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>
      </div>
    </div>
  );
}

export default function Signup() {
  const navigate = useNavigate();
  const { register, registerPartner, loading } = useAuth();

  const [role, setRole] = useState("CUSTOMER");
  const [fields, setFields] = useState(initialFields);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const navigationTimerRef = useRef(null);

  useEffect(() => () => {
    if (navigationTimerRef.current !== null) {
      window.clearTimeout(navigationTimerRef.current);
    }
  }, []);

  function updateField(key, value) {
    setFields(previous => ({ ...previous, [key]: value }));
    setError("");
  }

  function changeRole(nextRole) {
    setRole(nextRole);
    setError("");
    setSuccess("");
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (submittingRef.current || success) {
      return;
    }

    const name = fields.name.trim();
    const email = fields.email.trim().toLowerCase();
    const phone = fields.phone.trim();

    if (name.length < 2 || name.length > 100) {
      setError("Enter a name between 2 and 100 characters.");
      return;
    }

    if (fields.password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    if (new TextEncoder().encode(fields.password).length > 72) {
      setError("Password must not exceed 72 bytes.");
      return;
    }

    if (fields.password !== fields.confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    if (
      ((role !== "CUSTOMER" || phone) &&
        phone.replace(/\D/g, "").length < 7)
    ) {
      setError("Enter a valid phone number.");
      return;
    }

    if (
      role === "RESTAURANT" &&
      (fields.latitude === null || fields.longitude === null)
    ) {
      setError("Search for and select the restaurant pickup address.");
      return;
    }

    if (
      role === "RIDER" &&
      fields.vehicleType !== "BICYCLE" &&
      !fields.vehicleRegistration.trim()
    ) {
      setError("Enter the vehicle registration number.");
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setError("");

    try {
      let user;

      if (role === "CUSTOMER") {
        user = await register(
          name,
          email,
          fields.password,
          phone || undefined
        );
      } else if (role === "RESTAURANT") {
        user = await registerPartner("RESTAURANT", {
          name,
          restaurantName: fields.restaurantName.trim(),
          email,
          phone,
          address: fields.address.trim(),
          latitude: fields.latitude,
          longitude: fields.longitude,
          cuisineType: fields.cuisineType.trim(),
          password: fields.password,
        });
      } else {
        user = await registerPartner("RIDER", {
          name,
          email,
          phone,
          vehicleType: fields.vehicleType,
          ...(fields.vehicleRegistration.trim()
            ? { vehicleRegistration: fields.vehicleRegistration.trim() }
            : {}),
          operatingArea: fields.operatingArea.trim(),
          password: fields.password,
        });
      }

      setSuccess(
        `${roles.find(item => item.id === role)?.label} account created. Opening your dashboard...`
      );
      navigationTimerRef.current = window.setTimeout(() => {
        navigate(dashboards[user.role] || "/", { replace: true });
      }, 900);
    } catch (requestError) {
      const backendError = requestError.response?.data?.error;

      if (
        backendError?.code === "EMAIL_EXISTS" ||
        requestError.response?.status === 409
      ) {
        setError("An account with this email already exists. Please sign in.");
      } else if (requestError.response?.status === 429) {
        setError(
          backendError?.message ||
          "Too many registration attempts. Please wait and try again."
        );
      } else {
        const validationMessages = backendError?.details
          ?.map(issue => issue.message)
          .filter(Boolean);

        setError(
          validationMessages?.length
            ? validationMessages.join(". ")
            : backendError?.message ||
          "Unable to create your account. Please try again."
        );
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const isSubmitting = submitting || loading || Boolean(success);
  const selectedRole = roles.find(item => item.id === role);

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      <section className="hidden lg:flex flex-col justify-between bg-gradient-to-br from-red-600 via-red-700 to-red-950 p-12 text-white relative overflow-hidden xl:p-20">
        <div className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-white/5" />
        <div className="absolute -bottom-32 -left-32 h-80 w-80 rounded-full bg-white/5" />

        <div className="relative flex items-center gap-3">
          <div className="rounded-2xl bg-white/20 p-3">
            <Utensils size={28} />
          </div>
          <span className="text-2xl font-bold">Tomato Live</span>
        </div>

        <div className="relative">
          <p className="mb-5 text-sm font-semibold uppercase tracking-widest text-red-200">
            The smarter way to deliver
          </p>
          <h1 className="text-5xl font-bold leading-tight xl:text-6xl">
            Good food.
            <br />
            Smart delivery.
          </h1>
          <p className="mt-6 max-w-md text-lg text-red-100">
            From the kitchen to your doorstep, stay connected at every step.
          </p>

          <div className="mt-12 space-y-6">
            {features.map(({ icon: Icon, title, description }) => (
              <div key={title} className="flex items-center gap-4">
                <div className="rounded-xl bg-white/15 p-3">
                  <Icon size={24} />
                </div>
                <div>
                  <h3 className="font-semibold">{title}</h3>
                  <p className="text-sm text-red-200">{description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-sm text-red-200">
          Tomato Live — Smart Delivery Platform
        </p>
      </section>

      <section className="flex items-center justify-center bg-white px-5 py-8 sm:px-7 sm:py-12">
        <div className="w-full max-w-2xl">
          <div className="mb-7 flex items-center gap-2 text-red-600 lg:hidden">
            <Utensils size={27} />
            <span className="text-2xl font-bold">Tomato Live</span>
          </div>

          <h2 className="text-3xl font-bold text-gray-900 sm:text-4xl">
            Create your account
          </h2>
          <p className="mt-2 text-gray-500">
            Choose how you would like to use Tomato Live.
          </p>

          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {roles.map(({ id, label, description, icon: Icon }) => {
              const isSelected = role === id;

              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={isSelected}
                  disabled={isSubmitting}
                  onClick={() => changeRole(id)}
                  className={`rounded-2xl border p-4 text-left transition-colors disabled:opacity-60 ${
                    isSelected
                      ? "border-red-500 bg-red-50 ring-2 ring-red-100"
                      : "border-gray-200 hover:border-red-300 hover:bg-gray-50"
                  }`}
                >
                  <Icon
                    size={22}
                    className={isSelected ? "text-red-600" : "text-gray-500"}
                  />
                  <span className="mt-3 block text-sm font-bold text-gray-900">
                    {label}
                  </span>
                  <span className="mt-1 block text-xs leading-5 text-gray-500">
                    {description}
                  </span>
                </button>
              );
            })}
          </div>

          {error && (
            <div
              role="alert"
              className="mt-5 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
            >
              <AlertCircle size={18} className="shrink-0" />
              {error}
            </div>
          )}

          {success && (
            <div
              role="status"
              className="mt-5 flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800"
            >
              <CheckCircle size={18} className="shrink-0" />
              {success}
            </div>
          )}

          {role !== "CUSTOMER" && (
            <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              Demo partner onboarding only. No real identity, vehicle, or
              business verification has been performed.
            </p>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField
                id="signup-name"
                label={role === "RESTAURANT" ? "Owner name" : "Full name"}
                icon={UserRound}
                value={fields.name}
                onChange={value => updateField("name", value)}
                placeholder="Your full name"
                autoComplete="name"
                maxLength={100}
                disabled={isSubmitting}
              />
              <TextField
                id="signup-email"
                label="Email address"
                icon={Mail}
                type="email"
                value={fields.email}
                onChange={value => updateField("email", value)}
                placeholder="you@example.com"
                autoComplete="email"
                disabled={isSubmitting}
              />
            </div>

            <TextField
              id="signup-phone"
              label={role === "CUSTOMER" ? "Phone number (optional)" : "Phone number"}
              icon={UserRound}
              type="tel"
              value={fields.phone}
              onChange={value => updateField("phone", value)}
              placeholder="+1 555 123 4567"
              autoComplete="tel"
              required={role !== "CUSTOMER"}
              maxLength={24}
              inputMode="tel"
              disabled={isSubmitting}
            />

            {role === "RESTAURANT" && (
              <div className="space-y-5 rounded-2xl border border-gray-200 p-4 sm:p-5">
                <h3 className="font-bold text-gray-900">
                  Restaurant profile
                </h3>
                <TextField
                  id="signup-restaurant-name"
                  label="Restaurant name"
                  icon={Store}
                  value={fields.restaurantName}
                  onChange={value => updateField("restaurantName", value)}
                  placeholder="Your restaurant"
                  autoComplete="organization"
                  maxLength={120}
                  disabled={isSubmitting}
                />
                <RestaurantLocationPicker
                  address={fields.address}
                  location={
                    fields.latitude !== null &&
                    fields.longitude !== null
                      ? {
                          lat: fields.latitude,
                          lng: fields.longitude,
                        }
                      : null
                  }
                  disabled={isSubmitting}
                  onAddressChange={value => {
                    setFields(previous => ({
                      ...previous,
                      address: value,
                      latitude: null,
                      longitude: null,
                    }));
                    setError("");
                  }}
                  onSelect={selection => {
                    setFields(previous => ({
                      ...previous,
                      address: selection.address,
                      latitude: selection.latitude,
                      longitude: selection.longitude,
                    }));
                    setError("");
                  }}
                />
                <TextField
                  id="signup-cuisine"
                  label="Cuisine type"
                  icon={Utensils}
                  value={fields.cuisineType}
                  onChange={value => updateField("cuisineType", value)}
                  placeholder="e.g. South Indian, Pizza"
                  maxLength={80}
                  disabled={isSubmitting}
                />
              </div>
            )}

            {role === "RIDER" && (
              <div className="space-y-5 rounded-2xl border border-gray-200 p-4 sm:p-5">
                <h3 className="font-bold text-gray-900">
                  Delivery partner profile
                </h3>
                <div>
                  <label
                    htmlFor="signup-vehicle-type"
                    className="mb-2 block text-sm font-semibold text-gray-700"
                  >
                    Vehicle type
                  </label>
                  <div className="relative">
                    <Bike
                      size={19}
                      className="absolute left-4 top-3.5 text-gray-400"
                    />
                    <select
                      id="signup-vehicle-type"
                      value={fields.vehicleType}
                      onChange={event => {
                        updateField("vehicleType", event.target.value);
                        if (event.target.value === "BICYCLE") {
                          updateField("vehicleRegistration", "");
                        }
                      }}
                      disabled={isSubmitting}
                      className="w-full appearance-none rounded-xl border border-gray-300 bg-white py-3 pl-12 pr-4 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500 disabled:bg-gray-50"
                    >
                      <option value="MOTORCYCLE">Motorcycle</option>
                      <option value="SCOOTER">Scooter</option>
                      <option value="BICYCLE">Bicycle</option>
                    </select>
                  </div>
                </div>
                {fields.vehicleType !== "BICYCLE" && (
                  <TextField
                    id="signup-vehicle-registration"
                    label="Vehicle registration number"
                    icon={Bike}
                    value={fields.vehicleRegistration}
                    onChange={value =>
                      updateField("vehicleRegistration", value)
                    }
                    placeholder="Registration number"
                    autoComplete="off"
                    maxLength={32}
                    disabled={isSubmitting}
                  />
                )}
                <TextField
                  id="signup-operating-area"
                  label="Operating area"
                  icon={MapPin}
                  value={fields.operatingArea}
                  onChange={value => updateField("operatingArea", value)}
                  placeholder="City or neighborhood"
                  autoComplete="address-level2"
                  maxLength={120}
                  disabled={isSubmitting}
                />
                <p className="text-xs text-gray-500">
                  Your account starts offline. You will not receive delivery
                  offers until you choose Go Online in your dashboard.
                </p>
              </div>
            )}

            <div className="grid gap-5 sm:grid-cols-2">
              <PasswordField
                id="signup-password"
                label="Password"
                value={fields.password}
                onChange={value => updateField("password", value)}
                visible={showPassword}
                onToggle={() => setShowPassword(previous => !previous)}
                disabled={isSubmitting}
              />
              <PasswordField
                id="signup-confirm-password"
                label="Confirm password"
                value={fields.confirmPassword}
                onChange={value => updateField("confirmPassword", value)}
                visible={showConfirmPassword}
                onToggle={() =>
                  setShowConfirmPassword(previous => !previous)
                }
                disabled={isSubmitting}
                confirm
              />
            </div>
            <p className="text-xs text-gray-500">
              Passwords must contain at least 8 characters.
            </p>

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 py-3.5 font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <LoaderCircle size={20} className="animate-spin" />
                  {success ? "Account created" : "Creating account..."}
                </>
              ) : (
                <>
                  Create {selectedRole?.label.toLowerCase()} account
                  <ArrowRight size={20} />
                </>
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-gray-600">
            Already have an account?{" "}
            <Link
              to="/login"
              className="font-semibold text-red-600 hover:text-red-700"
            >
              Sign in
            </Link>
          </p>
        </div>
      </section>
    </div>
  );
}
