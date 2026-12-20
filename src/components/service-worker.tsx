"use client";

import { useEffect } from "react";
import { basePath, staticBuild } from "@/lib/base";

/** Офлайн-режим включается только в статической сборке: там есть sw.js. */
export function ServiceWorker() {
  useEffect(() => {
    if (!staticBuild || !("serviceWorker" in navigator)) return;
    const register = () => {
      navigator.serviceWorker
        .register(`${basePath}/sw.js`, { scope: `${basePath}/` })
        .catch(() => {
          // Офлайн — необязательное улучшение: без него приложение работает.
        });
    };
    if (document.readyState === "complete") register();
    else {
      window.addEventListener("load", register, { once: true });
      return () => window.removeEventListener("load", register);
    }
  }, []);
  return null;
}
