import React, { useState, useEffect } from 'react';
import { WifiOff, Wifi, X } from 'lucide-react';

export default function OfflineBanner() {
  const [isOnline, setIsOnline] = useState<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [showRestored, setShowRestored] = useState<boolean>(false);
  const [dismissed, setDismissed] = useState<boolean>(false);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setShowRestored(true);
      setDismissed(false);
      const timer = setTimeout(() => {
        setShowRestored(false);
      }, 4000);
      return () => clearTimeout(timer);
    };

    const handleOffline = () => {
      setIsOnline(false);
      setShowRestored(false);
      setDismissed(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (showRestored) {
    return (
      <div 
        role="status" 
        aria-live="polite"
        className="bg-emerald-600 text-white px-4 py-2 text-xs sm:text-sm font-medium flex items-center justify-between shadow-md transition-all duration-300"
      >
        <div className="flex items-center gap-2 mx-auto">
          <Wifi className="w-4 h-4 animate-bounce" />
          <span>Internet connection restored. Live civic data synchronization active.</span>
        </div>
      </div>
    );
  }

  if (!isOnline && !dismissed) {
    return (
      <div 
        role="alert" 
        aria-live="assertive"
        className="bg-amber-600 text-white px-4 py-2.5 text-xs sm:text-sm font-medium flex items-center justify-between shadow-md transition-all duration-300"
      >
        <div className="flex items-center gap-2 mx-auto">
          <WifiOff className="w-4 h-4" />
          <span>You are currently working offline. Cached records are accessible; online submissions require network access.</span>
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="text-white/80 hover:text-white p-1 rounded hover:bg-amber-700/50 transition"
          aria-label="Dismiss offline notice"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return null;
}
