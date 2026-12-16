# Contribuir

Las contribuciones deben preservar el análisis local, el libro de solo lectura y la separación entre cálculo determinista y redacción opcional del modelo.

## Flujo

1. Describe el problema o cambio y usa datos sintéticos en los ejemplos.
2. Crea una rama de trabajo desde `staging`.
3. Implementa el cambio y añade pruebas que cubran el comportamiento.
4. Abre una pull request hacia `staging` y describe su alcance, riesgos y comprobaciones.
5. Espera a que CI pase antes de pedir la integración.

GitHub mantiene `main` como rama predeterminada, mientras el flujo de trabajo del proyecto usa `staging` como base. CI se ejecuta en cada pull request y en pushes a `staging`. La persona responsable realiza la integración.

## Comprobaciones

Backend:

```powershell
cd backend
.venv\Scripts\pytest
.venv\Scripts\lint-imports
```

Add-in:

```powershell
cd add-in
npm test
npx tsc --noEmit
npm run lint
npm run build
npm run validate
```

## Datos y secretos

- No subas libros reales, identificadores, preguntas de usuarios, certificados, tokens, contraseñas ni ficheros `.env`.
- Usa fixtures sintéticos y elimina metadatos personales de capturas y ejemplos.
- No añadas un endpoint o logging de contenido de hoja sin revisar antes su impacto de privacidad.
- Configura secretos solo en el gestor de secretos del entorno correspondiente y verifica que no aparezcan en logs.

Para registrar un fallo, una plantilla pide los pasos, el resultado esperado y el resultado actual. No adjuntes hojas reales.
