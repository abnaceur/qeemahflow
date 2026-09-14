FROM postgres:16-alpine@sha256:cf78e76683b9ca8c5733cbbdce6c9262b45b6767934dd0a95e671f9a0fc20685
# Alpine's maintained C helper replaces the redundant Go-built gosu binary.
RUN apk upgrade --no-cache && apk add --no-cache su-exec && rm /usr/local/bin/gosu /usr/local/bin/su-exec && cp /sbin/su-exec /usr/local/bin/gosu
