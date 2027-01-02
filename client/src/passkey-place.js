// Passkeys gibt es nur über https mit einem Namen oder über localhost. Browser lehnen IP-Adressen ab.
export const passkeyPlace = ({ hostname, protocol }) => hostname === 'localhost'
  || (protocol === 'https:' && !/^(\d{1,3}\.){3}\d{1,3}$|^\[/.test(hostname));
