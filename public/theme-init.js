try {
  if (localStorage.getItem('sepanta-theme') === 'dark') {
    document.documentElement.classList.add('dark');
  }
} catch {
  // Theme preference is optional in restricted browser contexts.
}
