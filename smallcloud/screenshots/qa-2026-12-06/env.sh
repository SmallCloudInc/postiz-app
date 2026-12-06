# QA stack (qa-* containers) from the live release image. Throwaway values only.
export QA_IMAGE=smallcloud/postiz-app:v2.26.0-smallcloud.32
export QA_URL=http://localhost:4906
export QA_PG="docker exec qa-postgres psql -U qa -d qa -At -c"
