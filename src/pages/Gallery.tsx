import { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { CalendarIcon, MapPinIcon } from '@heroicons/react/24/outline';
import Seo from '../components/Seo';
import Lightbox from '../components/Lightbox';
import { CardSkeleton } from '../components/Skeleton';
import { getPageData } from '../ssr/pageData';
import type { GalleryImage } from '../types';

export default function Gallery() {
  const { pathname } = useLocation();
  const [sent] = useState(() => getPageData(pathname).gallery);
  const [images, setImages] = useState<GalleryImage[]>(sent ?? []);
  const [loading, setLoading] = useState(!sent);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);

  useEffect(() => {
    if (sent) return;
    fetch('/data/gallery.json')
      .then((r) => r.json())
      .then((data) => setImages(data))
      .catch((err) => console.error('Failed to fetch gallery:', err))
      .finally(() => setLoading(false));
  }, [sent]);

  const openLightbox = (index: number) => {
    setCurrentImageIndex(index);
    setLightboxOpen(true);
  };

  const handlePrevious = useCallback(() => {
    setCurrentImageIndex((prev) => (prev === 0 ? images.length - 1 : prev - 1));
  }, [images.length]);

  const handleNext = useCallback(() => {
    setCurrentImageIndex((prev) => (prev === images.length - 1 ? 0 : prev + 1));
  }, [images.length]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!lightboxOpen) return;
      if (e.key === 'ArrowLeft') handlePrevious();
      if (e.key === 'ArrowRight') handleNext();
      if (e.key === 'Escape') setLightboxOpen(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxOpen, handlePrevious, handleNext]);

  return (
    <>
      {/* noindex: the photos in public/data/gallery.json do not exist yet. Remove it (and add
          /gallery to the sitemap in server/ssr.cjs) once AICTiG has supplied real ones. */}
      <Seo
        noindex
        path="/gallery"
        crumbName="Gallery"
        title="Photo Gallery"
        description="Browse photos from AICTiG events, conferences, and activities"
      />
      <main className="bg-neutral-50 min-h-screen py-16">
        <div className="container-custom">
          {/* Header */}
          <div className="mb-8">
            <h1 className="text-3xl md:text-4xl font-bold text-neutral-900 mb-4">
              Photo Gallery
            </h1>
            <p className="text-lg text-neutral-600 max-w-3xl">
              Explore moments from our events, conferences, workshops, and activities
              across Africa
            </p>
          </div>

          {/* Gallery grid */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {[...Array(6)].map((_, i) => (
                <CardSkeleton key={i} />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {images.map((image, index) => (
                <article
                  key={image.id}
                  className="group bg-white rounded-lg shadow-md overflow-hidden hover:shadow-xl transition-shadow cursor-pointer"
                  onClick={() => openLightbox(index)}
                >
                  <div className="relative aspect-[4/3] overflow-hidden bg-neutral-200">
                    <img
                      src={image.image}
                      alt={`Gallery photo: ${image.title}`}
                      loading="lazy"
                      decoding="async"
                      width="400"
                      height="300"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                  <div className="p-4">
                    <h2 className="font-semibold text-neutral-900 mb-2 line-clamp-2">
                      {image.title}
                    </h2>
                    {image.caption && (
                      <p className="text-sm text-neutral-600 mb-3 line-clamp-2">
                        {image.caption}
                      </p>
                    )}
                    <div className="flex items-center gap-4 text-xs text-neutral-500">
                      {image.date && (
                        <div className="flex items-center gap-1">
                          <CalendarIcon className="w-4 h-4" />
                          <span>
                            {new Date(image.date).toLocaleDateString('en-US', {
                              month: 'short',
                              year: 'numeric',
                              timeZone: 'UTC',
                            })}
                          </span>
                        </div>
                      )}
                      {image.country && (
                        <div className="flex items-center gap-1">
                          <MapPinIcon className="w-4 h-4" />
                          <span>{image.country}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* Lightbox */}
      <Lightbox
        images={images}
        currentIndex={currentImageIndex}
        isOpen={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
        onPrevious={handlePrevious}
        onNext={handleNext}
      />
    </>
  );
}
