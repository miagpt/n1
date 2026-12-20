import Link from "next/link";

export const metadata = { title: "Страница не найдена" };

export default function NotFound() {
  return (
    <main className="wrap notfound">
      <h1>404</h1>
      <p>
        Такой страницы нет. В ScopeCut один экран — планировщик релиза, он
        открывается с главной.
      </p>
      <Link className="button" href="/">
        К планировщику
      </Link>
    </main>
  );
}
