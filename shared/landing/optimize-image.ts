export const optimizeImage = (file: File) => new Promise<File>((resolve, reject) => {
  const reader = new FileReader()
  reader.addEventListener('error', () => reject(new Error('read')))
  reader.addEventListener('load', () => {
    const source = typeof reader.result === 'string' ? reader.result : ''
    if (!source) {
      reject(new Error('empty'))
      return
    }

    const image = new Image()
    image.addEventListener('error', () => reject(new Error('decode')))
    image.addEventListener('load', () => {
      const maxSide = 1200
      const scale = Math.min(1, maxSide / image.naturalWidth, maxSide / image.naturalHeight)
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
      const context = canvas.getContext('2d')
      if (!context) {
        reject(new Error('canvas'))
        return
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error('encode'))
          return
        }
        const basename = file.name.replace(/\.[^.]+$/, '') || 'landing-image'
        resolve(new File([blob], `${basename}.webp`, { type: 'image/webp' }))
      }, 'image/webp', .74)
    })
    image.src = source
  })
  reader.readAsDataURL(file)
})
