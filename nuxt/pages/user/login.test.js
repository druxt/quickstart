/* global describe, expect, jest, test */

import { mount } from '@vue/test-utils'
import { createRenderer } from 'vue-server-renderer'
import Vue from 'vue'
import Login from './login.vue'

describe('user/login', () => {
  test('sends the browser to the backend when the auth module is loaded', () => {
    const $auth = { loginWith: jest.fn() }
    const wrapper = mount(Login, { mocks: { $auth } })
    expect(wrapper.text()).toBe('Redirecting...')
    expect($auth.loginWith).toHaveBeenCalledWith('drupal-authorization_code')
  })

  test('explains the missing client ID, without a Vue warning', () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    const wrapper = mount(Login)
    expect(wrapper.text()).toContain('Sign-in is not set up.')
    expect(error).not.toHaveBeenCalled()
    error.mockRestore()
  })

  // Server rendering runs created() but never mounted(). auth-next's
  // loginWith() reads window, so calling it there broke the page.
  test('does not start a login while rendering on the server', async () => {
    const $auth = { loginWith: jest.fn() }
    const vm = new Vue({
      extends: Login,
      beforeCreate() {
        this.$auth = $auth
      }
    })
    const html = await createRenderer().renderToString(vm)
    expect(html).toContain('Redirecting...')
    expect($auth.loginWith).not.toHaveBeenCalled()
  })
})
