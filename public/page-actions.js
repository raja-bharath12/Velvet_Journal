document.addEventListener('DOMContentLoaded', () => {
  const retryBtn = document.getElementById('vj-retry-btn');
  if (retryBtn) {
    retryBtn.addEventListener('click', () => window.location.reload());
  }
  const reloadHomeBtn = document.getElementById('vj-home-btn');
  if (reloadHomeBtn) {
    reloadHomeBtn.addEventListener('click', () => {
      window.location.href = '/';
    });
  }
});

if (window.location.pathname.endsWith('/offline.html')) {
  window.addEventListener('online', () => {
    window.location.reload();
  });
}
