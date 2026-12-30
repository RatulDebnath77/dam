import {
  getHeaders,
  getQuery,
  getRouterParam,
  readRawBody,
  setHeader,
  setResponseStatus
} from 'h3'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const apiUrl = (config.cdnApiUrl as string).replace(/\/$/, '')
  const apiBase = new URL(apiUrl)
  const apiBasePath = apiBase.pathname.replace(/\/$/, '')
  const path = getRouterParam(event, 'path') || ''
  const method = event.method
  const headers = new Headers()

  for (const [name, value] of Object.entries(getHeaders(event))) {
    if (value !== undefined) headers.set(name, value)
  }
  headers.delete('host')
  headers.delete('content-length')
  headers.delete('connection')
  if (config.cdnApiKey) headers.set('x-api-key', config.cdnApiKey as string)

  const body = method === 'GET' || method === 'HEAD'
    ? undefined
    : await readRawBody(event, false)

  const response = await $fetch.raw(`${apiUrl}/${path}`, {
    method,
    headers,
    query: getQuery(event),
    body,
    responseType: 'arrayBuffer',
    ignoreResponseError: true,
    redirect: 'manual'
  })

  setResponseStatus(event, response.status)

  const contentType = response.headers.get('content-type')
  const disposition = response.headers.get('content-disposition')
  const location = response.headers.get('location')
  const acceptRanges = response.headers.get('accept-ranges')
  const contentRange = response.headers.get('content-range')
  if (contentType) setHeader(event, 'content-type', contentType)
  if (disposition) setHeader(event, 'content-disposition', disposition)
  if (acceptRanges) setHeader(event, 'accept-ranges', acceptRanges)
  if (contentRange) setHeader(event, 'content-range', contentRange)
  if (location) {
    const target = new URL(location, `${apiUrl}/${path}`)
    if (
      target.origin === apiBase.origin
      && (!apiBasePath || target.pathname === apiBasePath || target.pathname.startsWith(`${apiBasePath}/`))
    ) {
      const targetPath = target.pathname.slice(apiBasePath.length)
      const proxyPath = `/api/cdn${targetPath.startsWith('/') ? targetPath : `/${targetPath}`}`
      setHeader(event, 'location', `${proxyPath}${target.search}${target.hash}`)
    } else {
      setHeader(event, 'location', location)
    }
  }

  if (method === 'HEAD') {
    const contentLength = response.headers.get('content-length')
    if (contentLength) setHeader(event, 'content-length', Number(contentLength))
    return undefined
  }
  if (response._data == null) return undefined
  return new Uint8Array(response._data)
})
