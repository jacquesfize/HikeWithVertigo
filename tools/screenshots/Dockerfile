# The image tag and the playwright version in package.json must stay the same:
# each version of Playwright only drives the browsers it was built for.
FROM mcr.microsoft.com/playwright:v1.66.1-noble
WORKDIR /tool
COPY package.json ./
RUN npm install --no-audit --no-fund --no-package-lock
COPY *.js ./
ENTRYPOINT ["node", "run.js"]
