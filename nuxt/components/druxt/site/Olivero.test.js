/* global describe, expect, test */

import { mount } from '@vue/test-utils'
import Olivero from './Olivero.vue'

describe('the Olivero site wrapper', () => {
  test('renders the page when DruxtSite has no regions to give it', () => {
    // With no block regions, DruxtSite passes the page in the default slot.
    const wrapper = mount(Olivero, {
      scopedSlots: { default: '<p class="page">The page</p>' },
    })
    expect(wrapper.find('.page').exists()).toBe(true)
  })

  test('renders each region in its Olivero class, and the page only once', () => {
    const wrapper = mount(Olivero, {
      scopedSlots: {
        default: '<p class="page">Every region</p>',
        content: '<p class="page">The content region</p>',
        social: '<p>Feed</p>',
      },
    })
    expect(wrapper.findAll('.page')).toHaveLength(1)
    expect(wrapper.find('.region--content').text()).toBe('The content region')
    expect(wrapper.find('.region--social').text()).toBe('Feed')
  })

  test('leaves out the default slot when there are regions but no content region', () => {
    // DruxtSite fills the default slot with every region whenever regions exist.
    const wrapper = mount(Olivero, {
      propsData: { regions: ['content_above', 'social'] },
      scopedSlots: {
        default: '<p class="page">Every region</p>',
        content_above: '<p class="page">The content above region</p>',
        social: '<p>Feed</p>',
      },
    })
    expect(wrapper.findAll('.page')).toHaveLength(1)
    expect(wrapper.find('.region--content-above').text()).toBe('The content above region')
  })
})
