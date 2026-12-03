import { defineStore } from 'pinia'
import axios from 'axios'

export const useAuthStore = defineStore('auth', () => {
  async function login(username, password) {
    const { data } = await axios.post(`${import.meta.env.VITE_BACK_URL}/auth/login`, {
      username,
      password,
    })
    localStorage.setItem('token', data.token)
  }

  async function checkSessionAndRedirect() {
    const token = localStorage.getItem('token')
    if (!token) return false

    try {
      await axios.get(`${import.meta.env.VITE_BACK_URL}/auth/session`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      return true
    } catch (error) {
      if (error.response?.status === 401) {
        localStorage.removeItem('token')
        return false
      }
      throw error
    }
  }

  async function logout() {
    const token = localStorage.getItem('token')
    try {
      if (token) {
        await axios.post(`${import.meta.env.VITE_BACK_URL}/auth/logout`, null, {
          headers: { Authorization: `Bearer ${token}` },
        })
      }
    } finally {
      localStorage.removeItem('token')
      localStorage.removeItem('user_id')
    }
  }

  return { login, checkSessionAndRedirect, logout }
})
