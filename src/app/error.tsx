"use client";

import { useEffect } from "react";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("ScopeCut:", error);
  }, [error]);

  return (
    <main className="wrap notfound">
      <h1>Что-то сломалось</h1>
      <p>
        Интерфейс упал, но черновик остался в браузере. Попробуйте перезагрузить
        экран — данные не потеряются.
      </p>
      <button type="button" className="primary" onClick={reset}>
        Перезагрузить экран
      </button>
    </main>
  );
}
