# One Dockerfile for all backend services: SERVICE picks which one to build.
#   docker build --build-arg SERVICE=user-service -t talksy-user-service .
FROM node:22-alpine
ARG SERVICE
ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/shared packages/shared
COPY services/${SERVICE} services/${SERVICE}
RUN npm ci --omit=dev --workspace services/${SERVICE} --workspace packages/shared \
  && mkdir -p services/${SERVICE}/uploads \
  && chown node:node services/${SERVICE}/uploads

USER node
WORKDIR /app/services/${SERVICE}
CMD ["node", "src/index.js"]
