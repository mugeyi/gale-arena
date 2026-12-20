// Optional conservative control. Installed only in a new comparison process.
export function install(variants,labels){
  if(Object.hasOwn(variants,'overlap11'))throw Error('duplicate control')
  const source=variants.lock11
  variants.overlap11={...source,eleven:{...source.eleven,line:false}}
  labels.overlap11='重叠恢复原周期'
  return variants.overlap11
}
