import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error(
      "404 Error: User attempted to access non-existent route:",
      location.pathname,
    );
  }, [location.pathname]);

  return (
    <div className="app-safe-screen min-h-screen flex items-center justify-center bg-slate-950 text-slate-100 px-6">
      <div className="text-center">
        <h1 className="text-4xl font-bold mb-4">Page not found</h1>
        <p className="text-lg text-slate-300 mb-6">That page is not part of the yard app.</p>
        <Link to="/" className="inline-flex min-h-11 items-center rounded-xl bg-emerald-600 px-4 font-bold text-white hover:bg-emerald-500">
          Back to the yard
        </Link>
      </div>
    </div>
  );
};

export default NotFound;
