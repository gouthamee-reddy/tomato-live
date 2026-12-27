import {
  createContext,
  useContext,
  useState,
} from "react";

import api from "../services/api";

const AuthContext = createContext(null);

function getStoredUser() {
  try {
    const token = localStorage.getItem("tomato_token");

    if (!token) return null;

    return JSON.parse(
      localStorage.getItem("tomato_user") || "null"
    );
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(getStoredUser);
  const [loading, setLoading] = useState(false);

  async function login(email, password) {
    setLoading(true);

    try {
      const response = await api.post("/auth/login", {
        email,
        password,
      });

      const { token, user: loggedInUser } = response.data;

      if (!token || !loggedInUser) {
        throw new Error("Invalid login response");
      }

      localStorage.setItem("tomato_token", token);

      localStorage.setItem(
        "tomato_user",
        JSON.stringify(loggedInUser)
      );

      setUser(loggedInUser);

      return loggedInUser;
    } finally {
      setLoading(false);
    }
  }

  async function register(name, email, password, phone) {
    setLoading(true);

    try {
      const response = await api.post("/auth/register", {
        name,
        email,
        password,
        ...(phone ? { phone } : {}),
      });

      const { token, user: registeredUser } = response.data;

      if (
        !token ||
        !registeredUser ||
        registeredUser.role !== "CUSTOMER"
      ) {
        throw new Error("Invalid customer registration response");
      }

      localStorage.setItem("tomato_token", token);
      localStorage.setItem(
        "tomato_user",
        JSON.stringify(registeredUser)
      );
      setUser(registeredUser);

      return registeredUser;
    } finally {
      setLoading(false);
    }
  }

  async function registerPartner(role, details) {
    const registrationEndpoints = {
      RESTAURANT: "/auth/register/restaurant",
      RIDER: "/auth/register/rider",
    };
    const endpoint = registrationEndpoints[role];

    if (!endpoint) {
      throw new Error("Unsupported partner registration type");
    }

    setLoading(true);

    try {
      const response = await api.post(endpoint, details);
      const { token, user: registeredUser } = response.data;

      if (
        !token ||
        !registeredUser ||
        registeredUser.role !== role
      ) {
        throw new Error("Invalid partner registration response");
      }

      localStorage.setItem("tomato_token", token);
      localStorage.setItem(
        "tomato_user",
        JSON.stringify(registeredUser)
      );
      setUser(registeredUser);

      return registeredUser;
    } finally {
      setLoading(false);
    }
  }

  function logout() {
    localStorage.removeItem("tomato_token");
    localStorage.removeItem("tomato_user");
    setUser(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        register,
        registerPartner,
        logout,
        isAuthenticated: Boolean(user),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error(
      "useAuth must be used inside AuthProvider"
    );
  }

  return context;
}