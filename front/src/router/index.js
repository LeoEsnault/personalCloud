import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth.store'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('../view/loginPage.vue')
    },
       {
      path: '/dashboard',
      name: 'dashboard',
      component: () => import('../view/dashboardPage.vue'),
      meta: { requiresAuth: true }
    }
  ],
})

router.beforeEach(async (to) => {
  if (to.meta.requiresAuth) {
    try {
      if (await useAuthStore().checkSessionAndRedirect()) return
    } catch (error) {
      console.error('Erreur de vérification de session :', error)
    }
    return { path: '/' }
  }
})

export default router
