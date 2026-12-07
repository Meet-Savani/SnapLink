import { Link, useSearchParams } from "react-router-dom";
import { Link2, ArrowLeft } from "lucide-react";

function NotFound() {
  const [searchParams] = useSearchParams();
  const invalidCode = searchParams.get("code");

  return (
    <div className="h-screen max-h-screen overflow-hidden flex flex-col bg-slate-50/80 text-slate-800 subtle-dot-pattern selection:bg-indigo-500 selection:text-white relative font-sans">
      {/* Ambient background light */}
      <div className="ambient-glow fixed inset-0 pointer-events-none -z-10" />

      {/* Clean Navbar - Contains Only SnapLink Brand Name */}
      <header className="w-full bg-white/80 backdrop-blur-md border-b border-slate-200/80 shrink-0">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center">
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-600 group-hover:from-indigo-700 group-hover:to-violet-700 flex items-center justify-center text-white shadow-md shadow-indigo-500/15 transition-all">
              <Link2 className="w-5 h-5 stroke-[2.5]" />
            </div>
            <span className="font-extrabold text-lg text-slate-900 tracking-tight">
              SnapLink
            </span>
          </Link>
        </div>
      </header>

      {/* Centered Main 404 Canvas - Non-scrollable */}
      <main className="flex-1 flex items-center justify-center px-4 overflow-hidden">
        <div className="max-w-sm w-full text-center">
          {/* URL Shortener Severed Link Animation */}
          <div className="relative inline-flex items-center justify-center mb-5">
            <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-3xl bg-white border border-slate-200 shadow-premium flex items-center justify-center relative overflow-hidden animate-float">
              {/* Subtle dot pattern inside card */}
              <div className="absolute inset-0 subtle-dot-pattern opacity-30 pointer-events-none" />

              {/* Animated Severed Link SVG */}
              <svg
                className="w-18 h-18 sm:w-20 sm:h-20"
                viewBox="0 0 100 100"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                {/* Left link loop (Pulls gently left) */}
                <g className="animate-link-left">
                  <path
                    d="M44 34H36C27.5 34 21 40.5 21 49C21 57.5 27.5 64 36 64H44"
                    stroke="#4f46e5"
                    strokeWidth="6"
                    strokeLinecap="round"
                  />
                  <path
                    d="M34 49H45"
                    stroke="#4f46e5"
                    strokeWidth="6"
                    strokeLinecap="round"
                  />
                </g>

                {/* Severed gap spark (Pulses in the middle) */}
                <g className="animate-spark">
                  <circle cx="50" cy="49" r="3.5" fill="#f43f5e" />
                  <path
                    d="M47 43L53 55"
                    stroke="#f43f5e"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                </g>

                {/* Right link loop (Missing destination, dashed, pulls gently right) */}
                <g className="animate-link-right">
                  <path
                    d="M56 34H64C72.5 34 79 40.5 79 49C79 57.5 72.5 64 64 64H56"
                    stroke="#94a3b8"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray="4 4"
                  />
                  <path
                    d="M55 49H66"
                    stroke="#94a3b8"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray="4 4"
                  />
                </g>
              </svg>

              {/* Status badge */}
              <span className="absolute bottom-2 px-2.5 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-[9px] font-bold text-rose-600 tracking-wide uppercase">
                Link Severed
              </span>
            </div>
          </div>

          {/* Clean 404 Headline */}
          <div className="text-4xl sm:text-5xl font-black text-slate-900 tracking-tight mb-1.5">
            404
          </div>

          <h1 className="text-lg sm:text-xl font-bold text-slate-900 mb-2">
            Link Not Found
          </h1>

          <p className="text-slate-500 text-xs sm:text-sm leading-relaxed mb-6 max-w-xs mx-auto">
            {invalidCode ? (
              <>
                The short link with code{" "}
                <span className="font-mono font-bold text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                  {invalidCode}
                </span>{" "}
                doesn&apos;t exist, has expired, or was mistyped.
              </>
            ) : (
              "The link you followed doesn't exist, was moved, or has been deleted."
            )}
          </p>

          {/* Only One Link To Back */}
          <div className="flex justify-center">
            <Link
              to="/"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs sm:text-sm rounded-xl shadow-md hover:shadow-indigo-500/15 transition-all active:scale-[0.98]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Home</span>
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}

export default NotFound;
