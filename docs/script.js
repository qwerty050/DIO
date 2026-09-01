document.addEventListener('DOMContentLoaded', () => {
    // Select all sections that we want to fade in
    const sections = document.querySelectorAll('section');

    // Create an Intersection Observer
    const observer = new IntersectionObserver((entries, observer) => {
        entries.forEach(entry => {
            // If the section is in the viewport, add the 'visible' class
            if (entry.isIntersecting) {
                entry.target.classList.add('visible');
                // Unobserve the element once it has become visible
                observer.unobserve(entry.target);
            }
        });
    }, {
        // Trigger when 10% of the element is visible
        threshold: 0.1,
        rootMargin: "0px 0px -50px 0px"
    });

    // Observe each section
    sections.forEach(section => {
        observer.observe(section);
    });
});
