"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";

export function useLoad<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await api<T>(url));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load");
    } finally {
      setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    let active = true;
    api<T>(url)
      .then((value) => {
        if (!active) return;
        setData(value);
        setError("");
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [url]);

  return { data, error, loading, reload, setData };
}
