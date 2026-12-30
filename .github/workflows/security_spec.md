# Pyramide — Spécification de Sécurité Firestore (Phase 0)

## 1. Invariants de Données & Isolation
1. **Super-Administrateur Unique :** Seul le compte Google vérifié (`email == "mohamedys044@gmail.com"` et `email_verified == true`) ou un UID explicitement présent dans `/admins/{uid}` possède les privilèges `isAdmin()`.
2. **Isolation PII (Personally Identifiable Information) :**
   - La date de naissance et l'Adresse ID des utilisateurs sont isolées dans `/users/{userId}/private/info` (strictement lisible/modifiable par `userId` ou `isAdmin()`).
   - Les coordonnées personnelles et contrats légaux (téléphone, e-mail, date de naissance artiste/producteur) sont isolés dans `/artistPages/{artistId}/legal/contract`.
   - Les coordonnées bancaires de réception de l'application sont isolées dans `/appConfig/finance` (strictement `isAdmin()`).
3. **Intégrité des Pages & Certification :** Un artiste ne peut pas s'auto-certifier (`isCertified == true`) ni approuver son propre statut d'éligibilité (`eligibilityStatus == "approved"`). Seul `isAdmin()` peut modifier ces champs.
4. **Confidentialité des Stories 24h :** Les documents `/artistPages/{artistId}/stories/{storyId}` ne sont accessibles en lecture qu'au propriétaire de la page, à l'Admin, ou aux fans ayant un document `/users/{uid}/follows/{artistId}` existant.
5. **Immutabilité Financière :** Les transactions dans `/transactions/{txId}` ne sont ni modifiables ni supprimables côté client (`allow update, delete: if false;`), et leur lecture est restreinte à l'acheteur, au créateur concerné ou à l'Admin.
6. **Intégrité Temporelle :** Toutes les créations et mises à jour vérifient `createdAt == request.time` et `updatedAt == request.time`.

## 2. Les 12 Charges Utiles Malveillantes ("Dirty Dozen")
1. **Shadow Update / Élévation de Privilège Artiste :** Un utilisateur tente de créer `/artistPages/art1` avec `isCertified: true` et `eligibilityStatus: "approved"`. -> `PERMISSION_DENIED`.
2. **Usurpation Admin par Email Non Vérifié :** Un attaquant avec `email: "mohamedys044@gmail.com"` et `email_verified: false` tente d'écrire dans `/appConfig/finance`. -> `PERMISSION_DENIED`.
3. **Lecture PII d'un Autre Utilisateur :** Un utilisateur authentifié `userB` tente `get(/users/userA/private/info)` pour lire la date de naissance de `userA`. -> `PERMISSION_DENIED`.
4. **Lecture Contrat Légal Tiers :** Un fan tente `get(/artistPages/art1/legal/contract)` pour lire le téléphone/email personnel du producteur. -> `PERMISSION_DENIED`.
5. **Lecture Coordonnées Bancaires App :** Un artiste tente `get(/appConfig/finance)`. -> `PERMISSION_DENIED`.
6. **Accès Story Non-Abonné :** Un fan non abonné à `art1` tente de lire `/artistPages/art1/stories/story1`. -> `PERMISSION_DENIED`.
7. **Injection de Champ Fantôme (Shadow Field) :** Un utilisateur tente d'ajouter `role: "superadmin"` dans `/users/{uid}`. -> `PERMISSION_DENIED` (`hasOnly`).
8. **Falsification d'Identité Auteur :** Un utilisateur `userA` tente de créer un `/works/w1` avec `ownerId: "userB"`. -> `PERMISSION_DENIED`.
9. **Modification Transaction Financière :** Un acheteur tente de modifier `grossAmountFcfa` dans `/transactions/tx1`. -> `PERMISSION_DENIED`.
10. **Falsification de Timestamp :** Un client envoie un `createdAt` antérieur au lieu de `request.time`. -> `PERMISSION_DENIED`.
11. **Empoisonnement d'ID (ID Poisoning) :** Un client tente d'écrire sous `/works/${'a'.repeat(500)}`. -> `PERMISSION_DENIED` (`isValidId`).
12. **Écriture Publicitaire Non Autorisée :** Un non-admin tente de créer une campagne dans `/ads/ad1`. -> `PERMISSION_DENIED`.
