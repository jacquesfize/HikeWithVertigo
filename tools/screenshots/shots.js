/**
 * Every image of the documentation, taken in this order.
 *
 * name: file name in docs/images, and the word to type to redo it
 * page: "empty" (nothing opened), "desktop" or "mobile" (example hike opened)
 * take: puts the page in the right state, then returns what to photograph:
 *       a locator, a list of locators (their common frame), or nothing for the visible page
 *
 * A page is shared by the shots that use it, so the map services are asked only once.
 * A shot must not count on an earlier one having run.
 */
const map = (page) => page.getByLabel('Carte 3D du parcours', { exact: true })
const preview = (page) => page.getByLabel('Aperçu 3D du passage', { exact: true })
const panel = (page, title) => page.getByRole('region', { name: title, exact: true })
/** Picks a section of the example from the list, as a person would: both 3D views move to it. */
const pickSection = (page, number) => page.getByRole('list', { name: 'Passages difficiles' }).getByRole('button').nth(number - 1).click()
/** Under the summit: the void is on one side and the view is wide. */
const LEDGE = 4
const SUMMIT = 6

export const shots = [
  {
    name: 'accueil', page: 'empty', about: 'Page before any file is opened',
    take: async () => {},
  },
  {
    name: 'nouveautes', page: 'empty', about: 'What changed, as shown once after an update',
    take: async (page) => {
      // As if the version before the latest one was the last seen
      const latest = await page.evaluate(() => Number(localStorage.getItem('news')))
      await page.evaluate((seen) => localStorage.setItem('news', String(seen)), latest - 1)
      await page.reload()
      return page.getByTestId('news-dialog')
    },
  },
  {
    name: 'vue-ensemble', page: 'desktop', about: 'Whole page with the example hike',
    take: async () => {},
  },
  {
    name: 'reglages', page: 'desktop', about: 'What scares you: sensitivity and five sliders',
    take: async (page) => panel(page, 'Ce qui vous fait peur'),
  },
  {
    name: 'carte', page: 'desktop', about: '3D map, on the last section',
    take: async (page) => {
      await pickSection(page, SUMMIT)
      return map(page)
    },
  },
  {
    name: 'apercu', page: 'desktop', about: '3D preview of a section, from afar',
    take: async (page) => {
      await pickSection(page, LEDGE)
      await preview(page).getByText('De loin', { exact: true }).click()
      return preview(page)
    },
  },
  {
    name: 'a-pied', page: 'desktop', about: '3D preview at eye level',
    take: async (page) => {
      await pickSection(page, LEDGE)
      await preview(page).getByText('À pied', { exact: true }).click()
      // The notice is shown once per visit
      const start = page.getByRole('button', { name: 'Voir à pied' })
      if (await start.isVisible()) await start.click()
      await page.getByLabel('Position dans le passage').fill('0.3')
      return preview(page)
    },
  },
  {
    name: 'detail', page: 'desktop', about: 'Height profile and list of sections',
    take: async (page) => {
      await pickSection(page, LEDGE)
      return panel(page, 'Le détail du parcours')
    },
  },
  {
    name: 'calcul', page: 'desktop', about: 'How the score of a section is made',
    take: async (page) => {
      await pickSection(page, LEDGE)
      await page.getByTestId('calc-open').click()
      return page.getByTestId('calc-dialog')
    },
  },
  {
    name: 'hors-ligne', page: 'desktop', about: 'Menu that saves the hike for offline use',
    take: async (page) => {
      const button = page.getByRole('button', { name: /^Hors ligne/ })
      await button.click()
      return [button, page.getByRole('group', { name: /^Hors ligne/ })]
    },
  },
  {
    name: 'export', page: 'desktop', about: 'Export buttons',
    take: async (page) => panel(page, 'Exporter'),
  },
  {
    name: 'mobile', page: 'mobile', about: 'Map on a phone, 375 px wide',
    take: async (page) => {
      await map(page).evaluate((e) => e.scrollIntoView({ block: 'center' }))
    },
  },
]
