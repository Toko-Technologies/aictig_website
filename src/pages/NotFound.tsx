import Seo from '../components/Seo';

export default function NotFound() {
  return (
    <main className="container-custom py-16">
      <Seo title="Page not found" description="This page does not exist." notFound />
      <div className="text-center">
        <h1 className="text-6xl font-bold text-neutral-900 mb-4">404</h1>
        <p className="text-xl text-neutral-600 mb-8">Page not found</p>
        <a href="/" className="btn-primary">
          Go Home
        </a>
      </div>
    </main>
  );
}
