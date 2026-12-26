FROM node:22-alpine AS build

WORKDIR /app

COPY package.json package-lock.json .npmrc ./
RUN npm ci

COPY . .

ENV NODE_ENV=production
RUN npm run build


FROM node:22-alpine AS app

WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app/dist dist
COPY --from=build /app/serve-prod.mjs serve-prod.mjs
COPY --from=build /app/package.json package.json

# There is no node_modules here, so dist/server has to contain every package.
# Loads all of its files and fails when one of them imports a package.
RUN node -e ' \
  for (const file of fs.readdirSync("dist/server", { recursive: true })) \
    if (file.endsWith(".js")) \
      import("./dist/server/" + file).catch((err) => { \
        if (/MODULE_NOT_FOUND$/.test(err.code)) throw err \
      })'

EXPOSE 3000
ENV PORT=3000
ENTRYPOINT [ "node", "serve-prod.mjs" ]
