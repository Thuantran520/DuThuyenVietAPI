// @ts-nocheck
(function () {
    function setMeta(attrName, attrVal, content) {
        if (!content) return;
        let el = document.querySelector(`meta[${attrName}="${attrVal}"]`);
        if (!el) {
            el = document.createElement('meta');
            el.setAttribute(attrName, attrVal);
            document.head.appendChild(el);
        }
        el.setAttribute('content', content);
    }

    function setCanonical(url) {
        if (!url) return;
        const fullUrl = url.startsWith('http') ? url : window.location.origin + url;
        let link = document.querySelector('link[rel="canonical"]');
        if (!link) {
            link = document.createElement('link');
            link.setAttribute('rel', 'canonical');
            document.head.appendChild(link);
        }
        link.setAttribute('href', fullUrl);
    }

    window.applySeoMetadata = function (cfg) {
        if (!cfg) return;
        if (cfg.title) document.title = cfg.title;

        setMeta('name', 'description', cfg.description);
        setMeta('name', 'keywords', cfg.keywords);
        setMeta('property', 'og:title', cfg.title);
        setMeta('property', 'og:description', cfg.description);
        setMeta('property', 'og:type', cfg.ogType || 'website');
        if (cfg.image) {
            const fullImg = cfg.image.startsWith('http') ? cfg.image : window.location.origin + cfg.image;
            setMeta('property', 'og:image', fullImg);
        }
        if (cfg.canonicalUrl) {
            const fullUrl = cfg.canonicalUrl.startsWith('http') ? cfg.canonicalUrl : window.location.origin + cfg.canonicalUrl;
            setMeta('property', 'og:url', fullUrl);
            setCanonical(cfg.canonicalUrl);
        }

        // JSON-LD Structured Data for Google Rich Snippets
        if (cfg.schemaType) {
            const existing = document.getElementById('dynamic-jsonld-seo');
            if (existing) existing.remove();

            const schema = {
                '@context': 'https://schema.org',
                '@type': cfg.schemaType,
                name: cfg.schemaName || cfg.title,
                description: cfg.description || ''
            };
            if (cfg.image) {
                schema.image = cfg.image.startsWith('http') ? cfg.image : window.location.origin + cfg.image;
            }
            if (cfg.address) {
                schema.address = {
                    '@type': 'PostalAddress',
                    streetAddress: cfg.address,
                    addressLocality: 'Hạ Long',
                    addressCountry: 'VN'
                };
            }
            if (cfg.ratingValue && Number(cfg.ratingValue) > 0 && Number(cfg.reviewCount) > 0) {
                schema.aggregateRating = {
                    '@type': 'AggregateRating',
                    ratingValue: Number(cfg.ratingValue),
                    reviewCount: Number(cfg.reviewCount)
                };
            }
            if (cfg.price && Number(cfg.price) > 0) {
                schema.offers = {
                    '@type': 'Offer',
                    priceCurrency: 'VND',
                    price: Number(cfg.price),
                    availability: 'https://schema.org/InStock'
                };
            }

            const script = document.createElement('script');
            script.id = 'dynamic-jsonld-seo';
            script.type = 'application/ld+json';
            script.text = JSON.stringify(schema);
            document.head.appendChild(script);
        }
    };
})();

