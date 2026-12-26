# The images that .github/workflows/build-and-push.yml builds and pushes.

variable "REPO" { default = "ghcr.io/factorio-builds/factorio-builds-tech" }
variable "VERSION" { default = "0.0.0-docker" }
variable "BRANCH" { default = "" }
variable "SHA" { default = "" }
variable "SOURCE" { default = "" }
variable "BUILD_URI" { default = "" }

# Each group is built on a runner of its own.
group "default" {
  targets = ["backend", "web", "fbsr"]
}

group "backend" {
  targets = ["test", "api", "identity"]
}

target "image" {
  labels = {
    "org.opencontainers.image.version"  = VERSION
    "org.opencontainers.image.source"   = SOURCE
    "org.opencontainers.image.revision" = SHA
    "org.opencontainers.image.ref.name" = BRANCH
  }
  attest = ["type=provenance,mode=max"]
  output = ["type=registry"]
}

target "build-information" {
  args = {
    version      = VERSION
    build_branch = BRANCH
    build_sha    = SHA
    build_uri    = BUILD_URI
  }
}

# The fast tests. Shares its build with the api and with identity.
target "test" {
  inherits = ["build-information"]
  context  = "backend"
  target   = "test"
  output   = ["type=cacheonly"]
}

target "api" {
  inherits = ["image", "build-information"]
  context  = "backend"
  target   = "api"
  tags     = ["${REPO}/api:${VERSION}"]
}

target "identity" {
  inherits = ["image", "build-information"]
  context  = "backend"
  target   = "identity"
  tags     = ["${REPO}/identity:${VERSION}"]
}

target "web" {
  inherits = ["image", "build-information"]
  context  = "frontend"
  tags     = ["${REPO}/web:${VERSION}"]
}

target "fbsr" {
  inherits   = ["image"]
  context    = "fbsr"
  tags       = ["${REPO}/fbsr:${VERSION}"]
  cache-from = ["type=registry,ref=${REPO}/fbsr:ci"]
  cache-to   = ["type=inline"]
}
