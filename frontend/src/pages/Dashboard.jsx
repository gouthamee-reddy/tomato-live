import { useAuth } from "../context/AuthContext";
import { LogOut, Utensils } from "lucide-react";

export default function Dashboard() {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen bg-gray-50">

      <header className="bg-white border-b border-gray-200 px-8 py-4 flex items-center justify-between">

        <div className="flex items-center gap-2 text-red-600">
          <Utensils size={26} />
          <span className="text-xl font-bold">
            Tomato Live
          </span>
        </div>

        <button
          onClick={logout}
          className="flex items-center gap-2 text-gray-600 hover:text-red-600"
        >
          <LogOut size={20} />
          Logout
        </button>

      </header>

      <main className="max-w-5xl mx-auto p-8">

        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8">

          <span className="bg-red-50 text-red-600 px-3 py-1 rounded-full text-sm font-semibold">
            {user.role}
          </span>

          <h1 className="mt-5 text-3xl font-bold">
            Welcome, {user.name}!
          </h1>

          <p className="mt-3 text-gray-500">
            You have successfully signed in to Tomato Live.
          </p>

          <div className="mt-6 text-sm space-y-2">
            <p>Email: {user.email}</p>
            <p>Role: {user.role}</p>
            <p>User ID: {user.id}</p>
          </div>

        </div>

      </main>
    </div>
  );
}