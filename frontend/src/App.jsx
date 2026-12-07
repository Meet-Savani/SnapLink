import { useState, useEffect, useCallback } from "react";
import axios from "axios";
import {
  Link2,
  Copy,
  Check,
  ExternalLink,
  QrCode,
  Download,
  Trash2,
  ArrowRight,
  AlertCircle,
  RefreshCw,
  Globe,
  X,
  Share2,
  Sparkles,
  Zap,
  BarChart2,
  Search,
  ClipboardPaste,
  MousePointerClick
} from "lucide-react";

const getUserId = () => {
  let id = localStorage.getItem("snaplink_user_id");
  if (!id) {
    id = "usr_" + Math.random().toString(36).substring(2, 9) + Date.now().toString(36);
    localStorage.setItem("snaplink_user_id", id);
  }
  return id;
};

function App() {
  const [userId] = useState(() => getUserId());
  const [originalUrl, setOriginalUrl] = useState("");
  const [shortUrlData, setShortUrlData] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [toast, setToast] = useState(null);
  const [error, setError] = useState(null);
  const [searchFilter, setSearchFilter] = useState("");
  const [selectedQrModal, setSelectedQrModal] = useState(null);
  const [deleteModal, setDeleteModal] = useState(null);
  const [links, setLinks] = useState([]);
  const [isFetchingLinks, setIsFetchingLinks] = useState(false);

  const API_BASE_URL =
    import.meta.env.VITE_API_BASE_URL ||
    (window.location.hostname === "localhost" ? "http://localhost:3000" : "");

  const showToast = (message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 2500);
  };

  // Fetch all links belonging to current user from backend database
  const fetchLinks = useCallback(async (isSilent = false) => {
    try {
      if (!isSilent) setIsFetchingLinks(true);
      const endpoint = API_BASE_URL
        ? `${API_BASE_URL.replace(/\/$/, "")}/api/links?userId=${encodeURIComponent(userId)}`
        : `/api/links?userId=${encodeURIComponent(userId)}`;
      const res = await axios.get(endpoint, {
        timeout: 6000,
        headers: { "x-user-id": userId },
      });
      if (res.data?.links) {
        setLinks(res.data.links);
      }
    } catch (e) {
      console.warn("Could not fetch remote links:", e.message);
    } finally {
      if (!isSilent) setIsFetchingLinks(false);
    }
  }, [API_BASE_URL, userId]);

  // Auto-sync links: on mount, on tab focus, on visibility change, and periodic background polling
  useEffect(() => {
    fetchLinks();

    const onFocus = () => fetchLinks(true);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        fetchLinks(true);
      }
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);

    // Silent periodic background poll every 4 seconds to keep click counts live
    const interval = setInterval(() => {
      fetchLinks(true);
    }, 4000);

    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      clearInterval(interval);
    };
  }, [fetchLinks]);

  // Handle immediate click increment and auto-fetch from DB
  const handleLinkVisit = (shortCode) => {
    // 1. Optimistic instant UI update
    setLinks((prev) =>
      prev.map((item) =>
        item.shortCode === shortCode
          ? { ...item, clicks: (item.clicks || 0) + 1 }
          : item
      )
    );
    // 2. Fetch fresh synced data from database right after backend tracks the redirect
    setTimeout(() => {
      fetchLinks(true);
    }, 1200);
  };

  // Handle URL form submit
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!originalUrl.trim()) return;

    setIsLoading(true);
    setError(null);

    let formattedUrl = originalUrl.trim();
    if (!/^https?:\/\//i.test(formattedUrl)) {
      formattedUrl = `https://${formattedUrl}`;
    }

    try {
      const endpoint = API_BASE_URL ? `${API_BASE_URL.replace(/\/$/, "")}/api/short` : "/api/short";
      const res = await axios.post(
        endpoint,
        { originalUrl: formattedUrl, userId },
        { timeout: 10000, headers: { "x-user-id": userId } }
      );

      const result = {
        shortUrl: res.data.shortUrl,
        shortCode: res.data.shortCode || res.data.shortUrl.split("/").pop(),
        originalUrl: formattedUrl,
        qrCodeImg: res.data.qrCodeImg,
        isExisting: res.data.isExisting,
      };

      setShortUrlData(result);

      if (res.data.isExisting) {
        showToast("Existing unique link retrieved!", "info");
      } else {
        showToast("Link shortened successfully!", "success");
      }

      fetchLinks();
    } catch (err) {
      console.error("Error shortening URL:", err);
      const errMsg =
        err.response?.data?.message ||
        "Could not shorten this URL. Please verify the web address and try again.";
      setError(errMsg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = async (text, id = "active") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      showToast("Copied to clipboard!", "success");
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      showToast("Failed to copy link", "error");
    }
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setOriginalUrl(text);
        showToast("Pasted from clipboard", "info");
      }
    } catch {
      showToast("Please paste directly into the box", "info");
    }
  };

  const handleShare = async (url) => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: "Shortened Link",
          url: url,
        });
      } catch (err) {
        if (err.name !== "AbortError") {
          handleCopy(url, "share");
        }
      }
    } else {
      handleCopy(url, "share");
    }
  };

  const handleDownloadQr = (qrDataUrl, shortCode) => {
    try {
      const link = document.createElement("a");
      link.href = qrDataUrl;
      link.download = `qr-${shortCode || "link"}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showToast("QR code downloaded", "success");
    } catch {
      showToast("Failed to download QR code", "error");
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteModal) return;
    const target = deleteModal;
    setDeleteModal(null);

    if (target.isClearAll) {
      try {
        setLinks([]);
        setShortUrlData(null);
        const endpoint = API_BASE_URL
          ? `${API_BASE_URL.replace(/\/$/, "")}/api/links?userId=${encodeURIComponent(userId)}`
          : `/api/links?userId=${encodeURIComponent(userId)}`;
        await axios.delete(endpoint, { headers: { "x-user-id": userId } });
        showToast("All links cleared", "info");
      } catch (e) {
        console.error("Failed to clear links:", e);
        showToast("Could not clear links", "error");
        fetchLinks();
      }
    } else {
      const shortCode = target.shortCode;
      try {
        setLinks((prev) => prev.filter((item) => item.shortCode !== shortCode));
        if (shortUrlData?.shortCode === shortCode) {
          setShortUrlData(null);
        }
        const endpoint = API_BASE_URL
          ? `${API_BASE_URL.replace(/\/$/, "")}/api/links/${shortCode}?userId=${encodeURIComponent(userId)}`
          : `/api/links/${shortCode}?userId=${encodeURIComponent(userId)}`;
        await axios.delete(endpoint, { headers: { "x-user-id": userId } });
        showToast("Link deleted", "info");
      } catch (e) {
        console.error("Failed to delete link:", e);
        showToast("Could not delete link", "error");
        fetchLinks();
      }
    }
  };

  // Filter links for search
  const filteredLinks = links.filter((item) => {
    if (!searchFilter.trim()) return true;
    const query = searchFilter.toLowerCase();
    return (
      item.shortUrl?.toLowerCase().includes(query) ||
      item.originalUrl?.toLowerCase().includes(query) ||
      item.shortCode?.toLowerCase().includes(query)
    );
  });

  const totalClicks = links.reduce((sum, item) => sum + (item.clicks || 0), 0);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50/70 text-slate-800 subtle-dot-pattern selection:bg-indigo-500 selection:text-white relative font-sans">
      {/* Ambient background light */}
      <div className="ambient-glow fixed inset-0 pointer-events-none -z-10" />

      {/* Top Navbar */}
      <header className="sticky top-0 z-30 w-full bg-white/80 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          {/* Brand */}
          <a href="/" className="flex items-center gap-2.5 group">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-600 group-hover:from-indigo-700 group-hover:to-violet-700 flex items-center justify-center text-white shadow-md shadow-indigo-500/15 transition-all">
              <Link2 className="w-5 h-5 stroke-[2.5]" />
            </div>
            <span className="font-extrabold text-lg text-slate-900 tracking-tight">
              SnapLink
            </span>
          </a>

          {/* Right Actions */}
          <div className="flex items-center gap-3">
            {links.length > 0 && (
              <a
                href="#links"
                className="text-xs sm:text-sm font-semibold text-slate-600 hover:text-indigo-600 px-3 py-1.5 rounded-xl hover:bg-slate-100 transition-colors flex items-center gap-1.5"
              >
                <span>My Links</span>
                <span className="text-[11px] font-bold px-1.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
                  {links.length}
                </span>
              </a>
            )}

            <button
              onClick={() => {
                setOriginalUrl("");
                setShortUrlData(null);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm transition-colors"
            >
              + Shorten New
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 pt-10 pb-16 sm:py-16">
        {/* Engaging Hero Header */}
        <div className="text-center mb-8 sm:mb-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-slate-200 text-indigo-600 text-xs font-semibold mb-3 shadow-sm">
            <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
            <span>Fast, Unique & Trackable Links</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-black text-slate-900 tracking-tight leading-tight mb-3">
            Shorten, Share &{" "}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 via-violet-600 to-indigo-600">
              Track Everywhere
            </span>
          </h1>

          <p className="text-slate-500 text-sm sm:text-base max-w-md mx-auto leading-relaxed">
            Generate clean, branded short links with instant downloadable QR codes and real-time click tracking.
          </p>
        </div>

        {/* Shortener Box */}
        <div className="bg-white rounded-3xl shadow-premium border border-slate-200/80 p-4 sm:p-7 mb-8">
          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row items-stretch gap-2.5">
            <div className="relative flex-1">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
                <Globe className="w-5 h-5 text-indigo-500/80" />
              </div>

              <input
                type="text"
                placeholder="Enter your link here..."
                value={originalUrl}
                onChange={(e) => setOriginalUrl(e.target.value)}
                required
                className="w-full pl-11 pr-24 py-3.5 bg-slate-50/70 hover:bg-slate-50 focus:bg-white border border-slate-200 rounded-2xl text-slate-800 placeholder-slate-400 text-sm sm:text-base focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all shadow-sm"
              />

              <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center gap-1">
                {originalUrl ? (
                  <button
                    type="button"
                    onClick={() => setOriginalUrl("")}
                    className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
                    title="Clear"
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handlePaste}
                    className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-indigo-600 bg-white hover:bg-indigo-50 rounded-lg border border-slate-200 shadow-sm transition-colors"
                    title="Paste from clipboard"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Paste</span>
                  </button>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading || !originalUrl.trim()}
              className="px-6 py-3.5 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white font-semibold text-sm sm:text-base rounded-2xl shadow-md hover:shadow-indigo-500/15 transition-all disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2 active:scale-[0.98] shrink-0"
            >
              {isLoading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Shortening...</span>
                </>
              ) : (
                <>
                  <span>Shorten</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Error Notice */}
          {error && (
            <div className="mt-4 p-3.5 rounded-2xl bg-rose-50 border border-rose-200/80 text-rose-800 text-xs sm:text-sm flex items-start gap-2.5 animate-fade-in">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <p className="flex-1 leading-relaxed">{error}</p>
              <button
                onClick={() => setError(null)}
                className="text-rose-500 hover:text-rose-700 p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Feature points */}
          <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
            <div className="flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-indigo-500" />
              <span>Instant 302 Redirection</span>
            </div>
            <div className="flex items-center gap-1.5">
              <BarChart2 className="w-3.5 h-3.5 text-violet-500" />
              <span>Live Click Counting</span>
            </div>
            <div className="flex items-center gap-1.5">
              <QrCode className="w-3.5 h-3.5 text-emerald-500" />
              <span>Free Downloadable QR Code</span>
            </div>
          </div>
        </div>

        {/* Dedicated Active Result Card */}
        {shortUrlData && (
          <div className="mb-10 bg-white rounded-3xl shadow-result border border-indigo-100 p-5 sm:p-7 animate-slide-up">
            <div className="flex items-center justify-between mb-4">
              {shortUrlData.isExisting ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 bg-amber-50 px-3 py-1 rounded-full border border-amber-200">
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  <span>Existing Unique Short Link</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Short Link Created!</span>
                </span>
              )}

              <span className="text-xs text-slate-400 font-mono">
                Code: {shortUrlData.shortCode}
              </span>
            </div>

            <div className="p-4 sm:p-5 bg-slate-50 rounded-2xl border border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-5">
              {/* Left details */}
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Your Shortened URL
                </span>
                <a
                  href={shortUrlData.shortUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => handleLinkVisit(shortUrlData.shortCode)}
                  className="text-xl sm:text-2xl font-black text-indigo-600 hover:text-indigo-700 hover:underline break-all inline-flex items-center gap-2"
                >
                  <span>{shortUrlData.shortUrl}</span>
                  <ExternalLink className="w-4 h-4 text-slate-400" />
                </a>
                <p className="text-xs text-slate-500 truncate mt-2 font-mono" title={shortUrlData.originalUrl}>
                  Destination: {shortUrlData.originalUrl}
                </p>
              </div>

              {/* Action buttons */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  onClick={() => handleCopy(shortUrlData.shortUrl, "active")}
                  className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-all shadow-sm ${
                    copiedId === "active"
                      ? "bg-emerald-600 text-white"
                      : "bg-indigo-600 hover:bg-indigo-700 text-white"
                  }`}
                >
                  {copiedId === "active" ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copy Link</span>
                    </>
                  )}
                </button>

                <button
                  onClick={() => setSelectedQrModal(shortUrlData)}
                  className="px-3.5 py-2.5 bg-white hover:bg-slate-100 text-slate-700 rounded-xl text-xs sm:text-sm font-semibold border border-slate-200 shadow-sm transition-colors flex items-center gap-1.5"
                >
                  <QrCode className="w-4 h-4 text-slate-500" />
                  <span>View QR</span>
                </button>

                <button
                  onClick={() => handleShare(shortUrlData.shortUrl)}
                  className="p-2.5 bg-white hover:bg-slate-100 text-slate-700 rounded-xl border border-slate-200 shadow-sm transition-colors"
                  title="Share link"
                >
                  <Share2 className="w-4 h-4 text-slate-500" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Recent Links Section */}
        <section id="links" className="mb-14">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 px-1">
            <div className="flex items-center gap-2.5">
              <h2 className="text-lg font-bold text-slate-900">
                Shortened Links
              </h2>
              {links.length > 0 && (
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  {links.length} total
                </span>
              )}
              {totalClicks > 0 && (
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                  <MousePointerClick className="w-3 h-3" />
                  <span>{totalClicks} clicks</span>
                </span>
              )}
              {links.length > 1 && (
                <button
                  onClick={() => setDeleteModal({ isClearAll: true })}
                  className="text-[11px] font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 px-2 py-0.5 rounded-lg border border-transparent hover:border-rose-200 transition-colors"
                  title="Clear all your shortened links"
                >
                  Clear all
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {links.length > 2 && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search links..."
                    value={searchFilter}
                    onChange={(e) => setSearchFilter(e.target.value)}
                    className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-indigo-500 w-36 sm:w-48 text-slate-700"
                  />
                </div>
              )}

              <button
                onClick={fetchLinks}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                title="Refresh links"
              >
                <RefreshCw className={`w-4 h-4 ${isFetchingLinks ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>

          {links.length === 0 ? (
            <div className="bg-white rounded-3xl border border-dashed border-slate-200 p-10 text-center text-slate-400 text-sm">
              <Link2 className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="font-semibold text-slate-700">No links created yet</p>
              <p className="text-xs text-slate-400 mt-1">
                Paste your first long URL in the box above to generate your short link.
              </p>
            </div>
          ) : filteredLinks.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-slate-400 text-xs">
              No links matched your search.
            </div>
          ) : (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-premium divide-y divide-slate-100 overflow-hidden">
              {filteredLinks.map((item) => (
                <div
                  key={item.shortCode}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <a
                        href={item.shortUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => handleLinkVisit(item.shortCode)}
                        className="font-bold text-sm sm:text-base text-indigo-600 hover:text-indigo-700 hover:underline break-all inline-flex items-center gap-1.5"
                      >
                        <span>{item.shortUrl}</span>
                        <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </a>

                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100 flex items-center gap-1">
                        <MousePointerClick className="w-3 h-3" />
                        <span>{item.clicks || 0} clicks</span>
                      </span>
                    </div>

                    <p
                      className="text-xs text-slate-500 truncate max-w-lg font-mono"
                      title={item.originalUrl}
                    >
                      {item.originalUrl}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    {/* View QR Code */}
                    {item.qrCodeImg && (
                      <button
                        onClick={() => setSelectedQrModal(item)}
                        className="p-2 text-slate-500 hover:text-indigo-600 bg-slate-50 hover:bg-indigo-50 rounded-xl border border-slate-200 transition-colors"
                        title="View QR Code"
                      >
                        <QrCode className="w-4 h-4" />
                      </button>
                    )}

                    {/* Copy Button */}
                    <button
                      onClick={() => handleCopy(item.shortUrl, item.shortCode)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors border ${
                        copiedId === item.shortCode
                          ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                          : "bg-white text-slate-700 hover:text-indigo-600 border-slate-200"
                      }`}
                    >
                      {copiedId === item.shortCode ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-slate-400" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>

                    {/* Delete item */}
                    <button
                      onClick={() => setDeleteModal(item)}
                      className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                      title="Delete link"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Clean Footer */}
      <footer className="w-full border-t border-slate-200/80 bg-white py-6 text-center text-xs text-slate-500 mt-auto">
        <div className="max-w-4xl mx-auto px-4 flex items-center justify-center">
          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2.5 sm:gap-4 text-xs text-slate-500">
            <span>© {new Date().getFullYear()} SnapLink</span>
          </div>
        </div>
      </footer>

      {/* QR Code Modal */}
      {selectedQrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 backdrop-blur-sm p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 text-center relative animate-slide-up">
            <button
              onClick={() => setSelectedQrModal(null)}
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-lg font-bold text-slate-900 mb-1">QR Code</h3>
            <p className="text-xs text-slate-400 truncate mb-5 px-3 font-mono">
              {selectedQrModal.shortUrl}
            </p>

            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/80 inline-block mb-5">
              <img
                src={selectedQrModal.qrCodeImg}
                alt="QR Code"
                className="w-44 h-44 rounded-xl object-contain"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() =>
                  handleDownloadQr(selectedQrModal.qrCodeImg, selectedQrModal.shortCode)
                }
                className="flex-1 py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-sm"
              >
                <Download className="w-4 h-4" />
                <span>Download PNG</span>
              </button>
              <button
                onClick={() => handleCopy(selectedQrModal.shortUrl, "modal")}
                className="py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors"
              >
                Copy Link
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Delete / Clear Permission Modal */}
      {deleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 text-center relative animate-slide-up">
            <button
              onClick={() => setDeleteModal(null)}
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center mx-auto mb-3.5 text-rose-600">
              <Trash2 className="w-6 h-6 stroke-[2]" />
            </div>

            <h3 className="text-lg font-bold text-slate-900 mb-1">
              {deleteModal.isClearAll ? "Clear All Links?" : "Delete This Link?"}
            </h3>

            <p className="text-xs text-slate-500 leading-relaxed mb-4 px-2">
              {deleteModal.isClearAll
                ? "Are you sure you want to delete all your shortened links? This action cannot be undone."
                : "Are you sure you want to remove this short link? Anyone visiting this URL will no longer be redirected."}
            </p>

            {!deleteModal.isClearAll && (
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 mb-5 text-left font-mono text-xs overflow-hidden">
                <div className="font-bold text-indigo-600 truncate">{deleteModal.shortUrl}</div>
                <div className="text-slate-400 truncate text-[11px] mt-0.5" title={deleteModal.originalUrl}>
                  {deleteModal.originalUrl}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDeleteModal(null)}
                className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs sm:text-sm font-semibold transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 px-4 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs sm:text-sm font-semibold transition-colors shadow-sm flex items-center justify-center gap-1.5 active:scale-[0.98]"
              >
                <Trash2 className="w-4 h-4" />
                <span>{deleteModal.isClearAll ? "Clear All" : "Delete"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Toast Notification */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 bg-slate-900 text-white text-xs font-medium px-4 py-3 rounded-2xl shadow-xl border border-slate-800 animate-slide-up">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default App;
