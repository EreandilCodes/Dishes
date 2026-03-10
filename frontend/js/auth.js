/**
 * AuthManager – JWT storage and auth headers for admin panel.
 * Same pattern as Eolite/KanjoWin. Token key: dishes_token.
 */
export class AuthManager {
  constructor() {
    this.token = localStorage.getItem('dishes_token');
    this.user  = JSON.parse(localStorage.getItem('dishes_user') || 'null');
  }

  getAuthHeaders() {
    return {
      'Authorization': `Bearer ${this.token}`,
      'Content-Type': 'application/json'
    };
  }

  async checkAuth() {
    if (!this.token) {
      window.location.href = '/login';
      return false;
    }
    try {
      const response = await fetch('/api/auth/me', {
        headers: { 'Authorization': `Bearer ${this.token}` }
      });
      if (!response.ok) { this.logout(); return false; }
      const ct = response.headers.get('content-type');
      if (!ct?.includes('application/json')) { this.logout(); return false; }

      const user = await response.json();
      this.user = user;
      localStorage.setItem('dishes_user', JSON.stringify(user));

      const userEl = document.getElementById('adminUserEmail');
      if (userEl) userEl.textContent = user.email;
      return true;
    } catch (error) {
      console.error('Auth check failed:', error);
      this.logout();
      return false;
    }
  }

  logout() {
    localStorage.removeItem('dishes_token');
    localStorage.removeItem('dishes_user');
    window.location.href = '/login';
  }
}
