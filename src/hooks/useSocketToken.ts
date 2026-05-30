"use client";

import { useCallback, useEffect, useState } from "react";

export function useSocketToken() {
  const [token, setToken] = useState<string | null>(null);

  const loadToken = useCallback(() => {
    fetch("/api/auth/token")
      .then((r) => r.json())
      .then((d) => setToken(d.token ?? null))
      .catch(() => setToken(null));
  }, []);

  useEffect(() => {
    loadToken();
    const onFocus = () => loadToken();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loadToken]);

  return token;
}
